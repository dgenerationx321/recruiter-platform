import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { type EventType, newId, QUEUES } from '@recruit/contracts';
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

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('Calendar sync (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let queue: Queue;
  let server: Server;
  const hits: { method: string; url: string; body: string }[] = [];
  let interviewId: string;
  let connectionId: string;

  beforeAll(async () => {
    // A stand-in for Google's token and Calendar endpoints.
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        hits.push({ method: req.method ?? '', url: req.url ?? '', body });
        res.setHeader('content-type', 'application/json');
        if (req.url === '/token') {
          res.end(JSON.stringify({ access_token: 'fresh-token', expires_in: 3600 }));
        } else if (req.method === 'DELETE') {
          res.statusCode = 204;
          res.end();
        } else {
          res.end(JSON.stringify({ id: 'google-event-1' }));
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const env = parseWorkerEnv({
      ...process.env,
      OUTBOX_POLL_MS: '200',
      GOOGLE_CALENDAR_CLIENT_ID: 'cid',
      GOOGLE_CALENDAR_CLIENT_SECRET: 'secret',
      GOOGLE_CALENDAR_API_URL: base,
      GOOGLE_OAUTH_TOKEN_URL: `${base}/token`,
    });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    await resetDatabase(prisma);
    await redis.flushdb();
    const orgId = (await seedReferenceData(prisma)).platformOrgId;
    const box = new SecretBox(env.APP_ENCRYPTION_KEY);

    const clientOrgId = newId();
    await prisma.organization.create({ data: { id: clientOrgId, type: 'client', name: 'Acme' } });
    const panelist = newId();
    await prisma.user.create({
      data: {
        id: panelist,
        userType: 'client',
        orgId: clientOrgId,
        fullName: 'Arjun',
        status: 'active',
      },
    });
    connectionId = newId();
    await prisma.calendarConnection.create({
      data: {
        id: connectionId,
        userId: panelist,
        provider: 'google',
        accountEmail: 'arjun@acme.example.com',
        refreshTokenEnc: box.encrypt('refresh-1'),
      },
    });
    const jobId = newId();
    await prisma.job.create({
      data: {
        id: jobId,
        orgId,
        clientOrgId,
        source: 'internal',
        title: 'Backend Engineer',
        description: '<p>APIs.</p>',
        minExpMonths: 0,
        maxExpMonths: 60,
        workMode: 'remote',
        employmentType: 'full_time',
        status: 'live',
        slug: `be-${jobId.slice(-8).toLowerCase()}`,
      },
    });
    const candidateId = newId();
    await prisma.candidate.create({
      data: { id: candidateId, orgId, source: 'manual', fullName: 'Asha Rao' },
    });
    const applicationId = newId();
    await prisma.application.create({
      data: {
        id: applicationId,
        orgId,
        jobId,
        candidateId,
        clientOrgId,
        source: 'sourced',
        stage: 'interview',
      },
    });
    interviewId = newId();
    await prisma.interview.create({
      data: {
        id: interviewId,
        orgId,
        applicationId,
        jobId,
        candidateId,
        clientOrgId,
        roundNo: 1,
        title: 'Technical round',
        mode: 'video',
        status: 'scheduled',
        scheduledStart: new Date(Date.now() + 86_400_000),
        scheduledEnd: new Date(Date.now() + 90_000_000),
        meetingLink: 'https://meet.example.com/x',
        createdBy: panelist,
        createdByType: 'client',
        participants: { create: [{ userId: panelist }] },
      },
    });

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.calendarSync));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    await new Promise((resolve) => server.close(resolve));
  });

  async function emit(eventType: EventType, payload: object) {
    const event = await prisma.outboxEvent.create({
      data: { eventType, aggregateType: 'interview', aggregateId: interviewId, payload },
    });
    return waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
  }

  it("writes a scheduled round to the panelist's Google calendar", async () => {
    expect(await emit('interview.scheduled', { v: 1, interviewId, kind: 'scheduled' })).toBe(
      'synced',
    );
    expect(hits.map((h) => `${h.method} ${h.url}`)).toEqual([
      'POST /token',
      'POST /calendar/v3/calendars/primary/events',
    ]);
    expect(hits[0]?.body).toContain('refresh_token=refresh-1');
    const created = JSON.parse(hits[1]!.body) as { summary: string; description: string };
    expect(created.summary).toBe('Interview: Asha Rao – Backend Engineer (round 1)');
    expect(created.description).toContain('Join: https://meet.example.com/x');
    expect(
      await prisma.calendarEventLink.findFirstOrThrow({ where: { interviewId } }),
    ).toMatchObject({ connectionId, externalId: 'google-event-1' });
    expect(
      await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connectionId } }),
    ).toMatchObject({ lastError: null, lastSyncedAt: expect.any(Date) });
  });

  it('moves the same event when the round is rescheduled, and removes it when cancelled', async () => {
    hits.length = 0;
    await emit('interview.scheduled', { v: 1, interviewId, kind: 'rescheduled' });
    // The access token from the first call is still fresh: no second token request.
    expect(hits.map((h) => `${h.method} ${h.url}`)).toEqual([
      'PUT /calendar/v3/calendars/primary/events/google-event-1',
    ]);

    hits.length = 0;
    await prisma.interview.update({ where: { id: interviewId }, data: { status: 'cancelled' } });
    await emit('interview.cancelled', { v: 1, interviewId });
    expect(hits.map((h) => `${h.method} ${h.url}`)).toEqual([
      'DELETE /calendar/v3/calendars/primary/events/google-event-1',
    ]);
    expect(await prisma.calendarEventLink.count({ where: { interviewId } })).toBe(0);
  });
});
