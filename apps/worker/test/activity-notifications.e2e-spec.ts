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
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv } from '../src/config/env';
import { RemindersService } from '../src/modules/notifications/application/reminders.service';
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

async function subjectTo(address: string): Promise<string> {
  return waitFor(async () => {
    const res = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    );
    const body = (await res.json()) as { messages: { Subject: string }[] };
    return body.messages[0]?.Subject;
  });
}

describe('Activity notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let queue: Queue;
  const run = newId().slice(-8).toLowerCase();
  const ids = {
    client: newId(),
    recruiter: newId(),
    reviewer: newId(),
    candidate: newId(),
    app: newId(),
    sub: newId(),
  };

  beforeAll(async () => {
    // Reminders are swept by hand in the test, not by the background timer.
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
      data: { id: ids.client, type: 'client', name: 'Acme Bank' },
    });
    const role = async (key: string) =>
      (await prisma.role.findFirstOrThrow({ where: { orgId: null, key } })).id;
    await prisma.user.create({
      data: {
        id: ids.recruiter,
        userType: 'internal',
        orgId,
        email: `rec.${run}@example.com`,
        fullName: 'Rohan',
        status: 'active',
        roles: { create: { roleId: await role('recruiter') } },
      },
    });
    await prisma.user.create({
      data: {
        id: ids.reviewer,
        userType: 'client',
        orgId: ids.client,
        email: `hm.${run}@acme.example.com`,
        fullName: 'Priya',
        status: 'active',
        roles: { create: { roleId: await role('client_admin') } },
      },
    });
    const jobId = newId();
    await prisma.job.create({
      data: {
        id: jobId,
        orgId,
        clientOrgId: ids.client,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>Build APIs.</p>',
        minExpMonths: 24,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        visibility: 'confidential',
        slug: `backend-${run}`,
        assignments: { create: { userId: ids.recruiter, role: 'recruiter' } },
      },
    });
    // A sourced candidate without a login: email only.
    await prisma.candidate.create({
      data: {
        id: ids.candidate,
        orgId,
        source: 'manual',
        fullName: 'Asha Rao',
        email: `asha.${run}@example.com`,
      },
    });
    await prisma.application.create({
      data: {
        id: ids.app,
        orgId,
        jobId,
        candidateId: ids.candidate,
        clientOrgId: ids.client,
        source: 'sourced',
        stage: 'submitted',
        ownerRecruiterId: ids.recruiter,
      },
    });
    const consentId = newId();
    await prisma.consent.create({
      data: {
        id: consentId,
        orgId,
        candidateId: ids.candidate,
        applicationId: ids.app,
        clientOrgId: ids.client,
        jobId,
        status: 'accepted',
        noticeVersion: 'share-with-client@1',
        requestedBy: ids.recruiter,
      },
    });
    await prisma.submission.create({
      data: {
        id: ids.sub,
        orgId,
        applicationId: ids.app,
        clientOrgId: ids.client,
        jobId,
        candidateId: ids.candidate,
        submittedBy: ids.recruiter,
        consentId,
        summary: 'Strong payments engineer.',
        keyPoints: ['Payments'],
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.notifications));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
  });

  async function emit(eventType: 'submission.created' | 'submission.decided', status?: string) {
    const event = await prisma.outboxEvent.create({
      data: {
        eventType,
        aggregateType: 'submission',
        aggregateId: ids.sub,
        payload: { v: 1, submissionId: ids.sub, ...(status ? { status } : {}) },
      },
    });
    return waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
  }

  it('tells the client (in-app and email) and the candidate (email) about a submission', async () => {
    expect(await emit('submission.created')).toBe('sent');
    const inbox = await prisma.notification.findMany({ where: { userId: ids.reviewer } });
    expect(inbox).toEqual([
      expect.objectContaining({
        kind: 'submission.created',
        title: 'New candidate for Backend Engineer',
        link: expect.stringMatching(/^\/jobs\/.+\/candidates$/),
        readAt: null,
      }),
    ]);
    expect(await subjectTo(`hm.${run}@acme.example.com`)).toBe(
      'A new candidate for Backend Engineer',
    );
    expect(await subjectTo(`asha.${run}@example.com`)).toBe('Your profile is with the employer');
  });

  it('tells our team about the client decision, once per person', async () => {
    await prisma.submission.update({
      where: { id: ids.sub },
      data: { clientStatus: 'shortlisted' },
    });
    expect(await emit('submission.decided', 'shortlisted')).toBe('sent');
    // The recruiter is submitter, owner and on the job: still one notification.
    expect(
      await prisma.notification.findMany({
        where: { userId: ids.recruiter, kind: 'submission.decided' },
      }),
    ).toEqual([expect.objectContaining({ title: 'Acme Bank shortlisted Asha Rao' })]);
  });

  it('delivers a message a recruiter sent, once, and records it as sent', async () => {
    const messageId = newId();
    const orgId = (await prisma.organization.findFirstOrThrow({ where: { type: 'platform' } })).id;
    await prisma.message.create({
      data: {
        id: messageId,
        orgId,
        channel: 'email',
        candidateId: ids.candidate,
        applicationId: ids.app,
        toAddress: `asha.${run}@example.com`,
        subject: `Quick question, Asha (${run})`,
        body: 'Hi Asha,\n\nAre you free for a call tomorrow?\n\nRohan',
        sentBy: ids.recruiter,
      },
    });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'message.requested',
        aggregateType: 'message',
        aggregateId: messageId,
        payload: { v: 1, messageId },
      },
    });
    const result = await waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    expect(result).toBe('sent');
    const sent = await prisma.message.findUniqueOrThrow({ where: { id: messageId } });
    expect(sent).toMatchObject({ status: 'sent', error: null });
    expect(sent.sentAt).not.toBeNull();
    expect(sent.providerMessageId).toBeTruthy();
    const res = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`subject:"Quick question, Asha (${run})"`)}`,
    );
    expect(((await res.json()) as { messages: unknown[] }).messages).toHaveLength(1);
  });

  it("reminds people of due tasks and tomorrow's interviews, once", async () => {
    const orgId = (await prisma.organization.findFirstOrThrow({ where: { type: 'platform' } })).id;
    const taskId = newId();
    await prisma.task.create({
      data: {
        id: taskId,
        orgId,
        title: 'Call Asha back',
        dueAt: new Date(Date.now() - 60_000),
        assigneeId: ids.recruiter,
        createdBy: ids.recruiter,
        subjectType: 'application',
        subjectId: ids.app,
      },
    });
    const interviewId = newId();
    const start = new Date(Date.now() + 2 * 3_600_000);
    await prisma.interview.create({
      data: {
        id: interviewId,
        orgId,
        applicationId: ids.app,
        jobId: (await prisma.application.findUniqueOrThrow({ where: { id: ids.app } })).jobId,
        candidateId: ids.candidate,
        clientOrgId: ids.client,
        roundNo: 1,
        title: 'Technical',
        mode: 'video',
        status: 'scheduled',
        scheduledStart: start,
        scheduledEnd: new Date(start.getTime() + 3_600_000),
        createdBy: ids.reviewer,
        createdByType: 'client',
      },
    });
    const reminders = app.get(RemindersService);
    expect(await reminders.sweep()).toBe(2);
    expect(await reminders.sweep()).toBe(0);
    expect(
      await prisma.notification.findMany({ where: { userId: ids.recruiter, kind: 'task.due' } }),
    ).toEqual([
      expect.objectContaining({
        title: 'Due now: Call Asha back',
        link: expect.stringMatching(/pipeline\?open=/),
      }),
    ]);
    expect(await subjectTo(`asha.${run}@example.com`)).toBeDefined();
    const res = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"asha.${run}@example.com" subject:"Your interview is coming up"`)}`,
    );
    expect(((await res.json()) as { messages: unknown[] }).messages).toHaveLength(1);
  });

  it('emails a job alert the new matching jobs, once per period', async () => {
    const orgId = (await prisma.organization.findFirstOrThrow({ where: { type: 'platform' } })).id;
    const seekerId = newId();
    await prisma.user.create({
      data: {
        id: seekerId,
        userType: 'candidate',
        orgId,
        email: `seeker.${run}@example.com`,
        fullName: 'Sam',
        status: 'active',
      },
    });
    await prisma.jobAlert.create({
      data: {
        id: newId(),
        userId: seekerId,
        criteria: { q: 'Backend', location: '', workMode: [], type: [], exp: null },
        frequency: 'daily',
        lastSentAt: new Date(Date.now() - 2 * 86_400_000),
      },
    });
    // The Backend Engineer job above is live; make it public and recently published.
    await prisma.job.updateMany({
      where: { slug: `backend-${run}` },
      data: { visibility: 'public', publishedAt: new Date(Date.now() - 3_600_000) },
    });
    const reminders = app.get(RemindersService);
    expect(await reminders.sweep()).toBe(1);
    expect(await reminders.sweep()).toBe(0);
    expect(
      await prisma.notification.findMany({ where: { userId: seekerId, kind: 'job.alert' } }),
    ).toEqual([
      expect.objectContaining({
        title: '1 new job for "Backend"',
        link: '/jobs?q=Backend&sort=recent',
      }),
    ]);
    expect(await subjectTo(`seeker.${run}@example.com`)).toBe('New jobs for "Backend"');
  });

  it('reminds the client and finance about an overdue invoice once per stage', async () => {
    const orgId = (await prisma.organization.findFirstOrThrow({ where: { type: 'platform' } })).id;
    const financeId = newId();
    await prisma.user.create({
      data: {
        id: financeId,
        userType: 'internal',
        orgId,
        email: `fin.${run}@example.com`,
        fullName: 'Farah',
        status: 'active',
        roles: {
          create: {
            roleId: (await prisma.role.findFirstOrThrow({ where: { orgId: null, key: 'finance' } }))
              .id,
          },
        },
      },
    });
    const invoiceId = newId();
    const day = (offset: number) => {
      const d = new Date(Date.now() + 5.5 * 3_600_000 + offset * 86_400_000);
      return new Date(`${d.toISOString().slice(0, 10)}T00:00:00.000Z`);
    };
    await prisma.invoice.create({
      data: {
        id: invoiceId,
        orgId,
        clientOrgId: ids.client,
        invoiceNo: `INV/T/${run.slice(-4)}`,
        kind: 'placement',
        status: 'partially_paid',
        issueDate: day(-40),
        dueDate: day(-8),
        subtotalPaise: 1_00_000_00n,
        cgstPaise: 0n,
        sgstPaise: 0n,
        igstPaise: 18_000_00n,
        totalPaise: 1_18_000_00n,
        paidPaise: 18_000_00n,
        createdBy: financeId,
      },
    });
    const reminders = app.get(RemindersService);
    expect(await reminders.sweep()).toBe(1);
    expect(await reminders.sweep()).toBe(0);
    expect(
      (await prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).reminderStage,
    ).toBe(2);
    const [toFinance] = await prisma.notification.findMany({
      where: { userId: financeId, kind: 'invoice.overdue' },
    });
    expect(toFinance).toMatchObject({
      title: `INV/T/${run.slice(-4)} for Acme Bank is 8 days overdue`,
      body: '₹1,00,000.00 outstanding.',
      link: `/admin/invoices/${invoiceId}`,
    });
    expect(await subjectTo(`hm.${run}@acme.example.com`)).toBe(
      `Invoice INV/T/${run.slice(-4)} is 8 days overdue`,
    );
  });

  it('sends each client one morning digest of what waits for them', async () => {
    // An earlier test shortlisted the submission; put it back in the client's queue.
    await prisma.submission.update({ where: { id: ids.sub }, data: { clientStatus: 'pending' } });
    const reminders = app.get(RemindersService);
    const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
    // 07:30 IST: too early.
    expect(await reminders.sweepClientDigests(new Date(`${today}T02:00:00.000Z`))).toBe(0);
    // 10:00 IST: the submission from the start of this file still waits for a decision.
    const tenAm = new Date(`${today}T04:30:00.000Z`);
    expect(await reminders.sweepClientDigests(tenAm)).toBe(1);
    expect(await reminders.sweepClientDigests(tenAm)).toBe(0);
    const [digest] = await prisma.notification.findMany({
      where: { userId: ids.reviewer, kind: 'client.digest' },
    });
    // An earlier test's interview may also fall on today (IST), depending on when this runs.
    expect(digest).toMatchObject({
      title: expect.stringMatching(/^Your day: 1 to review(, 1 interviews today)?$/),
      link: expect.stringMatching(/^\/jobs\/[0-9A-Z]{26}\/candidates$/),
    });
  });
});
