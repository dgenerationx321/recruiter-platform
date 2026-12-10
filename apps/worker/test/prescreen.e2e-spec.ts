import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { newId, QUEUES } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import { SecretBox } from '@recruit/server-core';
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv } from '../src/config/env';
import { WorkerModule } from '../src/worker.module';

const MAILPIT = process.env.TEST_MAILPIT_URL ?? 'http://localhost:8026';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('Pre-screen follow-up (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let notifications: Queue;
  let screening: Queue;
  const run = newId().slice(-8).toLowerCase();
  const ids = {
    client: newId(),
    recruiter: newId(),
    candidate: newId(),
    app: newId(),
    pre: newId(),
  };
  const token = `tok_${run}_abcdefghijklmnopqrst`;
  const email = `meera.${run}@example.com`;

  beforeAll(async () => {
    const env = parseWorkerEnv({
      ...process.env,
      OUTBOX_POLL_MS: '200',
      REMINDER_POLL_MS: '600000',
    });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    await resetDatabase(prisma);
    await redis.flushdb();
    const orgId = (await seedReferenceData(prisma)).platformOrgId;
    await prisma.organization.create({
      data: { id: ids.client, type: 'client', name: 'Orchid Bank' },
    });
    const role = (await prisma.role.findFirstOrThrow({ where: { orgId: null, key: 'recruiter' } }))
      .id;
    await prisma.user.create({
      data: {
        id: ids.recruiter,
        userType: 'internal',
        orgId,
        email: `rec.${run}@example.com`,
        fullName: 'Rohan',
        status: 'active',
        roles: { create: { roleId: role } },
      },
    });
    const jobId = newId();
    await prisma.job.create({
      data: {
        id: jobId,
        orgId,
        clientOrgId: ids.client,
        source: 'internal',
        title: 'Credit Analyst',
        description: '<p>Credit.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'hybrid',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'public',
        slug: `credit-${run}`,
        questions: {
          create: [
            {
              position: 0,
              prompt: 'Can you join within 30 days?',
              type: 'yes_no',
              isKnockout: true,
              expectedAnswer: 'yes',
            },
            {
              position: 1,
              prompt: 'Years in credit analysis?',
              type: 'number',
              isKnockout: true,
              expectedAnswer: '3',
            },
          ],
        },
      },
    });
    const [q1, q2] = await prisma.jobScreeningQuestion.findMany({
      where: { jobId },
      orderBy: { position: 'asc' },
    });
    await prisma.candidate.create({
      data: { id: ids.candidate, orgId, source: 'manual', fullName: 'Meera Iyer', email },
    });
    await prisma.application.create({
      data: {
        id: ids.app,
        orgId,
        jobId,
        candidateId: ids.candidate,
        clientOrgId: ids.client,
        source: 'sourced',
        stage: 'new',
        ownerRecruiterId: ids.recruiter,
        knockoutFailed: true,
        answers: {
          create: [
            { questionId: q1!.id, prompt: q1!.prompt, answer: 'yes', passed: true },
            { questionId: q2!.id, prompt: q2!.prompt, answer: '2', passed: false },
          ],
        },
      },
    });
    await prisma.preScreen.create({
      data: {
        id: ids.pre,
        orgId,
        applicationId: ids.app,
        tokenHash: run.padEnd(64, '0'),
        tokenEnc: new SecretBox(env.APP_ENCRYPTION_KEY).encrypt(token),
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
        createdBy: ids.recruiter,
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    notifications = app.get<Queue>(getQueueToken(QUEUES.notifications));
    screening = app.get<Queue>(getQueueToken(QUEUES.screening));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
  });

  /** One outbox row; waits for its job on each queue it is routed to. */
  async function emit(eventType: 'prescreen.sent' | 'prescreen.completed', queues: Queue[]) {
    const event = await prisma.outboxEvent.create({
      data: {
        eventType,
        aggregateType: 'pre_screen',
        aggregateId: ids.pre,
        payload: { v: 1, preScreenId: ids.pre },
      },
    });
    return Promise.all(
      queues.map((queue) =>
        waitFor(async () => {
          const job = await queue.getJob(`outbox-${event.id.toString()}`);
          return job && (await job.isCompleted()) && job.returnvalue != null
            ? (job.returnvalue as string)
            : undefined;
        }),
      ),
    );
  }

  it('emails the candidate the chat link', async () => {
    expect(await emit('prescreen.sent', [notifications])).toEqual(['sent']);
    const message = await waitFor(async () => {
      const res = await fetch(
        `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
      );
      const body = (await res.json()) as { messages: { ID: string; Subject: string }[] };
      return body.messages[0];
    });
    expect(message.Subject).toBe('A few quick questions about Credit Analyst at Orchid Bank');
    const full = (await (await fetch(`${MAILPIT}/api/v1/message/${message.ID}`)).json()) as {
      Text: string;
    };
    expect(full.Text).toContain(`/prescreen/${token}`);
  });

  it('summarises the answers and tells the recruiter once the chat is done', async () => {
    await prisma.preScreen.update({
      where: { id: ids.pre },
      data: { status: 'completed', completedAt: new Date() },
    });
    expect(await emit('prescreen.completed', [screening, notifications])).toEqual([
      'summarised',
      'sent',
    ]);
    const pre = await prisma.preScreen.findUniqueOrThrow({ where: { id: ids.pre } });
    expect(pre.summary).toMatchObject({ recommendation: 'hold' });
    expect(pre.summaryMode).toBe('rules');
    const inbox = await waitFor(async () => {
      const rows = await prisma.notification.findMany({
        where: { userId: ids.recruiter, kind: 'prescreen.completed' },
      });
      return rows.length > 0 ? rows : undefined;
    });
    expect(inbox[0]).toMatchObject({
      title: 'Meera Iyer answered the pre-screen for Credit Analyst',
      body: 'One or more must-have answers did not match.',
    });
    expect(
      await prisma.aiRun.count({ where: { feature: 'prescreen_summary', entityId: ids.pre } }),
    ).toBe(1);
  });
});
