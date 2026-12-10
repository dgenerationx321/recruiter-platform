import { createHmac } from 'node:crypto';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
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
import { DeliverWebhooksUseCase } from '../src/modules/webhooks';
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

interface Received {
  headers: IncomingMessage['headers'];
  body: string;
}

describe('Webhooks (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let queue: Queue;
  let server: Server;
  let base: string;
  let box: SecretBox;
  let orgId: string;
  let replyWith = 200;
  const received: Received[] = [];

  beforeAll(async () => {
    const env = parseWorkerEnv({
      ...process.env,
      OUTBOX_POLL_MS: '200',
      // The receiver below listens on loopback; retries are swept by hand.
      WEBHOOK_ALLOW_PRIVATE_URLS: 'true',
      WEBHOOK_RETRY_POLL_MS: '600000',
    });
    box = new SecretBox(env.APP_ENCRYPTION_KEY);
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString()));
      req.on('end', () => {
        received.push({ headers: req.headers, body });
        res.statusCode = replyWith;
        res.end(replyWith === 200 ? 'ok' : 'receiver is down');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    await resetDatabase(prisma);
    await redis.flushdb();
    orgId = (await seedReferenceData(prisma)).platformOrgId;
    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.webhooks));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    await new Promise((resolve) => server.close(resolve));
  });

  async function endpoint(events: string[], path: string) {
    const id = newId();
    await prisma.webhookEndpoint.create({
      data: {
        id,
        orgId,
        name: `CRM ${path}`,
        url: `${base}${path}`,
        secretEnc: box.encrypt(`whsec_${path}`),
        secretHint: 'test',
        events,
        createdBy: newId(),
      },
    });
    return id;
  }

  async function emitLead() {
    const leadId = newId();
    await prisma.lead.create({
      data: {
        id: leadId,
        orgId,
        companyName: 'Orbit Labs',
        contactName: 'Ritu Sharma',
        email: 'ritu@orbit.example.com',
        source: 'website',
      },
    });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'lead.created',
        aggregateType: 'lead',
        aggregateId: leadId,
        payload: { v: 1, leadId },
      },
    });
    const outcome = await waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    return { leadId, outcome };
  }

  it('posts a signed lead to the CRM that asked for leads, and only to it', async () => {
    const crm = await endpoint(['lead.created', 'lead.updated'], '/crm');
    await endpoint(['invoice.issued'], '/accounts');
    const { leadId, outcome } = await emitLead();
    expect(outcome).toBe('sent');
    expect(received).toHaveLength(1);
    const [hit] = received;
    const body = JSON.parse(hit!.body) as {
      id: string;
      type: string;
      data: { lead: Record<string, unknown> };
    };
    expect(body).toMatchObject({
      type: 'lead.created',
      data: {
        lead: {
          id: leadId,
          companyName: 'Orbit Labs',
          email: 'ritu@orbit.example.com',
          stage: 'new',
        },
      },
    });
    expect(hit!.headers['recruit-event']).toBe('lead.created');
    expect(hit!.headers['recruit-delivery']).toBe(body.id);
    const [t, v1] = String(hit!.headers['recruit-signature']).split(',');
    const timestamp = t!.slice(2);
    const expected = createHmac('sha256', 'whsec_/crm')
      .update(`${timestamp}.${hit!.body}`)
      .digest('hex');
    expect(v1).toBe(`v1=${expected}`);
    const delivery = await prisma.webhookDelivery.findFirstOrThrow({ where: { endpointId: crm } });
    expect(delivery).toMatchObject({ status: 'succeeded', attempts: 1, responseStatus: 200 });
  });

  it('keeps a failed delivery and retries it later with the same id', async () => {
    received.length = 0;
    await prisma.webhookEndpoint.updateMany({ data: { active: false } });
    const flaky = await endpoint(['lead.created'], '/flaky');
    replyWith = 503;
    await emitLead();
    const failed = await prisma.webhookDelivery.findFirstOrThrow({ where: { endpointId: flaky } });
    expect(failed).toMatchObject({ status: 'pending', attempts: 1, responseStatus: 503 });
    expect(failed.error).toContain('503');
    expect(failed.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 30_000);
    expect(await prisma.webhookEndpoint.findUniqueOrThrow({ where: { id: flaky } })).toMatchObject({
      failureCount: 1,
    });

    // The receiver is back; the retry is due.
    replyWith = 200;
    await prisma.webhookDelivery.update({
      where: { id: failed.id },
      data: { nextAttemptAt: new Date(Date.now() - 1_000) },
    });
    expect(await app.get(DeliverWebhooksUseCase).sweep()).toBe(1);
    const retried = await prisma.webhookDelivery.findUniqueOrThrow({ where: { id: failed.id } });
    expect(retried).toMatchObject({ status: 'succeeded', attempts: 2 });
    const ids = received.map((r) => (JSON.parse(r.body) as { id: string }).id);
    expect(ids).toEqual([failed.id, failed.id]);
    expect(await prisma.webhookEndpoint.findUniqueOrThrow({ where: { id: flaky } })).toMatchObject({
      failureCount: 0,
    });
  });

  it('sends a ping when an admin tests the endpoint', async () => {
    received.length = 0;
    const id = await endpoint(['lead.created'], '/ping');
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'webhook.test_requested',
        aggregateType: 'webhook_endpoint',
        aggregateId: id,
        payload: { v: 1, endpointId: id },
      },
    });
    await waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) ? true : undefined;
    });
    expect(received).toHaveLength(1);
    expect(JSON.parse(received[0]!.body)).toMatchObject({
      type: 'ping',
      data: { endpoint: { id } },
    });
  });
});
