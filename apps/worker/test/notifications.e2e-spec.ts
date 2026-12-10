import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { newId, QUEUES } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import { randomToken, SecretBox, sha256Hex } from '@recruit/server-core';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv } from '../src/config/env';
import { OutboxRelayService } from '../src/modules/outbox-relay';
import { WorkerModule } from '../src/worker.module';

const MAILPIT = process.env.TEST_MAILPIT_URL ?? 'http://localhost:8026';

interface MailpitSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

async function mailTo(address: string): Promise<{ subject: string; html: string; text: string }> {
  const summary = await waitFor(async () => {
    const res = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`,
    );
    const body = (await res.json()) as { messages: MailpitSummary[] };
    return body.messages[0];
  });
  const message = (await (await fetch(`${MAILPIT}/api/v1/message/${summary.ID}`)).json()) as {
    Subject: string;
    HTML: string;
    Text: string;
  };
  return { subject: message.Subject, html: message.HTML, text: message.Text };
}

describe('Outbox relay and notifications (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let box: SecretBox;
  let queue: Queue;
  const run = newId().slice(-8).toLowerCase();

  beforeAll(async () => {
    const env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200' });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    box = new SecretBox(env.APP_ENCRYPTION_KEY);
    await resetDatabase(prisma);
    await redis.flushdb();
    await seedReferenceData(prisma);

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

  async function enqueue(options: {
    purpose: 'login_otp' | 'invite' | 'password_reset';
    channel: 'email' | 'sms';
    target: string;
    secret: string;
    userId?: string;
    eventType: 'auth.otp_requested' | 'iam.user_invited' | 'auth.password_reset_requested';
    expired?: boolean;
  }): Promise<{ challengeId: string; outboxId: bigint }> {
    const challengeId = newId();
    await prisma.authChallenge.create({
      data: {
        id: challengeId,
        purpose: options.purpose,
        channel: options.channel,
        target: options.target,
        userId: options.userId ?? null,
        secretHash: sha256Hex(options.secret),
        secretEnc: box.encrypt(options.secret),
        maxAttempts: 5,
        expiresAt: new Date(Date.now() + (options.expired ? -1_000 : 600_000)),
      },
    });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: options.eventType,
        aggregateType: 'auth_challenge',
        aggregateId: challengeId,
        payload: { v: 1, challengeId, requestId: `test-${challengeId}` },
      },
    });
    return { challengeId, outboxId: event.id };
  }

  async function jobResult(outboxId: bigint): Promise<unknown> {
    return waitFor(async () => {
      const job = await queue.getJob(`outbox-${outboxId.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? job.returnvalue
        : undefined;
    });
  }

  it('relays a sign-in code event and emails the code', async () => {
    const target = `riya.${run}@example.com`;
    const { outboxId } = await enqueue({
      purpose: 'login_otp',
      channel: 'email',
      target,
      secret: '482915',
      eventType: 'auth.otp_requested',
    });

    const mail = await mailTo(target);
    expect(mail.subject).toBe('482915 is your TalentBridge sign-in code');
    expect(mail.text).toContain('482915');
    expect(mail.html).toContain('letter-spacing:10px');

    expect(await jobResult(outboxId)).toBe('sent');
    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: outboxId } });
    expect(row.publishedAt).not.toBeNull();
  });

  it('sends an invite whose link opens the internal portal with the token', async () => {
    const userId = newId();
    const platform = await prisma.organization.findFirstOrThrow({ where: { type: 'platform' } });
    const target = `neha.${run}@talentbridge.test`;
    await prisma.user.create({
      data: {
        id: userId,
        orgId: platform.id,
        userType: 'internal',
        email: target,
        fullName: 'Neha <Kapoor>',
        status: 'invited',
      },
    });
    const secret = randomToken();
    const { challengeId } = await enqueue({
      purpose: 'invite',
      channel: 'email',
      target,
      secret,
      userId,
      eventType: 'iam.user_invited',
    });

    const mail = await mailTo(target);
    expect(mail.subject).toBe('You have been invited to TalentBridge');
    expect(mail.text).toContain(
      `http://localhost:3002/accept-invite?token=${challengeId}.${secret}`,
    );
    // User-supplied names are escaped in HTML.
    expect(mail.html).toContain('Neha &lt;Kapoor&gt;');
  });

  it('delivers SMS codes through the configured SMS sender, not email', async () => {
    const { outboxId } = await enqueue({
      purpose: 'login_otp',
      channel: 'sms',
      target: '+919876543210',
      secret: '135790',
      eventType: 'auth.otp_requested',
    });
    expect(await jobResult(outboxId)).toBe('sent');
  });

  it('skips codes that expired before delivery', async () => {
    const target = `late.${run}@example.com`;
    const { outboxId } = await enqueue({
      purpose: 'login_otp',
      channel: 'email',
      target,
      secret: '000111',
      eventType: 'auth.otp_requested',
      expired: true,
    });
    expect(await jobResult(outboxId)).toBe('skipped');
  });

  it('retries an event whose payload cannot be relayed, without blocking others', async () => {
    const bad = await prisma.outboxEvent.create({
      data: {
        eventType: 'auth.otp_requested',
        aggregateType: 'x',
        aggregateId: 'x',
        payload: { v: 2 },
      },
    });
    await app.get(OutboxRelayService).relayOnce();
    const row = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: bad.id } });
    expect(row.publishedAt).toBeNull();
    expect(row.attempts).toBeGreaterThanOrEqual(1);
    expect(row.availableAt.getTime()).toBeGreaterThan(Date.now());
    expect(row.lastError).toBeTruthy();
  });
});
