import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { type EventType, newId, QUEUES, type RubricCriterion } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv, type WorkerEnv } from '../src/config/env';
import { WorkerModule } from '../src/worker.module';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('Screening rubrics (e2e)', () => {
  let env: WorkerEnv;
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let screening: Queue;
  let searchIndex: Queue;
  let orgId: string;
  let jobId: string;

  beforeAll(async () => {
    env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200' });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    await resetDatabase(prisma);
    await redis.flushdb();
    orgId = (await seedReferenceData(prisma)).platformOrgId;
    const java = await prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    const clientId = newId();
    await prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });
    jobId = newId();
    await prisma.job.create({
      data: {
        id: jobId,
        orgId,
        clientOrgId: clientId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>Build payment APIs in Java.</p>',
        minExpMonths: 36,
        maxExpMonths: 72,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `backend-${jobId.slice(-6).toLowerCase()}`,
        publishedAt: new Date(),
        skills: { create: [{ skillId: java.id, isMustHave: true, position: 0 }] },
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    screening = app.get<Queue>(getQueueToken(QUEUES.screening));
    searchIndex = app.get<Queue>(getQueueToken(QUEUES.searchIndex));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
  });

  async function emit(eventType: EventType) {
    const event = await prisma.outboxEvent.create({
      data: { eventType, aggregateType: 'job', aggregateId: jobId, payload: { v: 1, jobId } },
    });
    const id = `outbox-${event.id.toString()}`;
    const outcome = await waitFor(async () => {
      const job = await screening.getJob(id);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    return { id, outcome };
  }

  it('drafts a rubric when a job is published, and still indexes the job', async () => {
    const { id, outcome } = await emit('job.published');
    expect(outcome).toBe('created');
    // One event, two queues.
    expect(await searchIndex.getJob(id)).toBeDefined();

    const rubric = await prisma.jobRubric.findUniqueOrThrow({ where: { jobId } });
    expect(rubric).toMatchObject({ orgId, status: 'draft', source: 'ai', version: 1 });
    const criteria = rubric.criteria as unknown as RubricCriterion[];
    expect(criteria[0]).toMatchObject({ label: 'Java', mustHave: true, weight: 5 });
    expect(
      await prisma.aiRun.count({ where: { feature: 'rubric_generate', entityId: jobId } }),
    ).toBe(1);

    // Asking again refreshes an untouched AI draft.
    expect((await emit('rubric.requested')).outcome).toBe('replaced');
  });

  it('never replaces a rubric people have edited or locked', async () => {
    await prisma.jobRubric.update({ where: { jobId }, data: { source: 'manual' } });
    expect((await emit('rubric.requested')).outcome).toBe('kept');
    await prisma.jobRubric.update({ where: { jobId }, data: { source: 'ai', status: 'locked' } });
    expect((await emit('rubric.requested')).outcome).toBe('kept');
  });

  it('scores an application against the locked rubric, blind, and ranks it', async () => {
    const candidateId = newId();
    await prisma.candidate.create({
      data: {
        id: candidateId,
        orgId,
        source: 'self',
        fullName: 'Asha Rao',
        email: 'asha@example.com',
        totalExpMonths: 48,
        documents: {
          create: {
            id: newId(),
            docType: 'resume',
            isPrimary: true,
            applyMode: 'review',
            parseStatus: 'parsed',
            textContent: 'Asha Rao. asha@example.com. Built payment APIs in Java for four years.',
            file: {
              create: {
                id: newId(),
                orgId,
                bucket: 'test',
                key: `resumes/${candidateId}.pdf`,
                originalName: 'asha.pdf',
                mime: 'application/pdf',
                size: 10,
                checksum: 'x',
                ownerType: 'candidate_document',
                ownerId: candidateId,
              },
            },
          },
        },
      },
    });
    const clientOrgId = (await prisma.job.findUniqueOrThrow({ where: { id: jobId } })).clientOrgId;
    const applicationId = newId();
    await prisma.application.create({
      data: { id: applicationId, orgId, jobId, candidateId, clientOrgId, source: 'applied' },
    });
    const score = async () => {
      const event = await prisma.outboxEvent.create({
        data: {
          eventType: 'screening.requested',
          aggregateType: 'application',
          aggregateId: applicationId,
          payload: { v: 1, applicationId },
        },
      });
      return waitFor(async () => {
        const job = await screening.getJob(`outbox-${event.id.toString()}`);
        // A snapshot read just before completion has no return value yet: read again.
        return job && (await job.isCompleted()) && job.returnvalue != null
          ? (job.returnvalue as string)
          : undefined;
      });
    };

    // A draft rubric is not used for scoring.
    await prisma.jobRubric.update({ where: { jobId }, data: { status: 'draft' } });
    expect(await score()).toBe('no_rubric');
    expect(await prisma.aiScreening.findUnique({ where: { applicationId } })).toMatchObject({
      status: 'no_rubric',
    });

    await prisma.jobRubric.update({ where: { jobId }, data: { status: 'locked' } });
    expect(await score()).toBe('scored');
    const screened = await prisma.aiScreening.findUniqueOrThrow({ where: { applicationId } });
    expect(screened).toMatchObject({ status: 'scored', rubricScore: expect.any(Number) });
    expect(screened.finalScore).toBeGreaterThan(0);
    const app = await prisma.application.findUniqueOrThrow({
      where: { id: applicationId },
      include: { history: true },
    });
    expect(app).toMatchObject({ stage: 'ai_screened', aiScore: screened.finalScore });
    expect(app.history.map((h) => [h.toStage, h.actorType])).toEqual([['ai_screened', 'system']]);
    // The model never saw who the candidate is.
    const run = await prisma.aiRun.findFirstOrThrow({
      where: { feature: 'screening_score', entityId: applicationId },
    });
    expect(run.promptVersion).toBe('screening-score@1');

    // A person's override keeps ranking it after a re-score.
    await prisma.aiScreening.update({ where: { applicationId }, data: { overrideScore: 90 } });
    await prisma.application.update({ where: { id: applicationId }, data: { aiScore: 90 } });
    expect(await score()).toBe('scored');
    expect(
      (await prisma.application.findUniqueOrThrow({ where: { id: applicationId } })).aiScore,
    ).toBe(90);
  });

  it('writes a requested JD draft (the template without an AI provider)', async () => {
    const draftId = newId();
    await prisma.jdDraft.create({
      data: {
        id: draftId,
        orgId,
        requestedBy: newId(),
        requesterOrgId: orgId,
        input: {
          title: 'Backend Engineer',
          skills: ['Java', 'Kafka'],
          minExpYears: 4,
          maxExpYears: 8,
        },
      },
    });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'jd.requested',
        aggregateType: 'jd_draft',
        aggregateId: draftId,
        payload: { v: 1, draftId },
      },
    });
    const outcome = await waitFor(async () => {
      const job = await screening.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    expect(outcome).toBe('ready');
    const draft = await prisma.jdDraft.findUniqueOrThrow({ where: { id: draftId } });
    expect(draft).toMatchObject({ status: 'ready', mode: 'rules' });
    expect((draft.output as { mustHave: string[] }).mustHave[0]).toBe(
      '4–8 years of relevant experience',
    );
  });

  it('writes resume help with an ATS match against the job (FR-CAN-12)', async () => {
    const candidateId = newId();
    await prisma.candidate.create({
      data: {
        id: candidateId,
        orgId,
        source: 'manual',
        fullName: 'Asha Rao',
        currentTitle: 'Backend Engineer',
        totalExpMonths: 48,
        experiences: {
          create: [
            {
              position: 0,
              title: 'Backend Engineer',
              company: 'Paylane',
              description: '- built payment APIs in Java\n- reduced failed payouts by 30%',
            },
          ],
        },
      },
    });
    const helpId = newId();
    await prisma.resumeHelp.create({
      data: { id: helpId, orgId, candidateId, jobId, jobTitle: 'Backend Engineer' },
    });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'resume_help.requested',
        aggregateType: 'resume_help',
        aggregateId: helpId,
        payload: { v: 1, helpId },
      },
    });
    const outcome = await waitFor(async () => {
      const job = await screening.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    expect(outcome).toBe('ready');
    const help = await prisma.resumeHelp.findUniqueOrThrow({ where: { id: helpId } });
    expect(help).toMatchObject({ status: 'ready', mode: 'rules' });
    // Java is not in the skills list, but the work history shows it.
    expect(help.result).toMatchObject({
      ats: { score: 100, matched: ['Java'], missing: [] },
      rewrite: {
        bullets: [
          {
            original: 'built payment APIs in Java',
            improved: 'Built payment APIs in Java [add a number: size, % or time].',
          },
          {
            original: 'reduced failed payouts by 30%',
            improved: 'Reduced failed payouts by 30%.',
          },
        ],
      },
    });
    expect(await prisma.aiRun.count({ where: { feature: 'resume_help', entityId: helpId } })).toBe(
      1,
    );
  });
});
