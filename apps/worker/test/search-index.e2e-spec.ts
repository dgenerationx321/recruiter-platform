import { Client } from '@elastic/elasticsearch';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { type EventType, newId, QUEUES } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv } from '../src/config/env';
import { JobIndex } from '../src/modules/search';
import type { JobDocument } from '../src/modules/search/domain/job-document';
import { WorkerModule } from '../src/worker.module';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 15_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

describe('Search indexing of jobs (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let es: Client;
  let queue: Queue;
  let index: JobIndex;
  let platformOrgId: string;
  let clientId: string;

  beforeAll(async () => {
    const env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200' });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    es = new Client({ node: env.ELASTICSEARCH_URL });
    await resetDatabase(prisma);
    await redis.flushdb();
    // A clean test index each run; the dev indices have no prefix and are never touched.
    await es.indices.delete({ index: 'test_jobs_v1', ignore_unavailable: true });
    platformOrgId = (await seedReferenceData(prisma)).platformOrgId;
    clientId = newId();
    await prisma.organization.create({ data: { id: clientId, type: 'client', name: 'Acme' } });

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.searchIndex));
    index = app.get(JobIndex);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    await es.close();
  });

  async function createJob(): Promise<string> {
    const id = newId();
    const java = await prisma.skill.findFirstOrThrow({ where: { slug: 'java' } });
    const pune = await prisma.location.findFirstOrThrow({ where: { slug: 'pune-maharashtra' } });
    await prisma.job.create({
      data: {
        id,
        orgId: platformOrgId,
        clientOrgId: clientId,
        source: 'client',
        title: 'Senior Java Developer',
        description: '<p>Build payment APIs.</p>',
        minExpMonths: 48,
        maxExpMonths: 96,
        workMode: 'hybrid',
        employmentType: 'full_time',
        status: 'live',
        slug: `senior-java-developer-${id.slice(-6).toLowerCase()}`,
        skills: { create: { skillId: java.id, isMustHave: true } },
        locations: { create: { locationId: pune.id } },
      },
    });
    return id;
  }

  async function emit(jobId: string, eventType: EventType = 'job.updated') {
    const event = await prisma.outboxEvent.create({
      data: {
        eventType,
        aggregateType: 'job',
        aggregateId: jobId,
        payload:
          eventType === 'job.status_changed'
            ? { v: 1, jobId, from: 'live', to: 'on_hold' }
            : { v: 1, jobId },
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

  const read = async (id: string) => {
    await es.indices.refresh({ index: index.alias });
    const res = await es.get<Record<string, unknown>>(
      { index: index.alias, id },
      { ignore: [404] },
    );
    return res.found ? { source: res._source, version: res._version } : null;
  };

  it('creates the versioned index behind its alias', async () => {
    await index.ensure();
    expect(index.index).toBe('test_jobs_v1');
    expect(await es.indices.existsAlias({ name: 'test_jobs', index: 'test_jobs_v1' })).toBe(true);
  });

  it('indexes a job from its outbox event, with names and plain-text description', async () => {
    const id = await createJob();
    expect(await emit(id, 'job.published')).toBe('indexed');
    expect(await read(id)).toEqual({
      version: 1,
      source: expect.objectContaining({
        title: 'Senior Java Developer',
        description: 'Build payment APIs.',
        status: 'live',
        client: { id: clientId, name: 'Acme' },
        skills: ['Java'],
        mustHaveSkills: ['Java'],
        locations: ['Pune'],
        states: ['Maharashtra'],
      }),
    });
  });

  it('follows status changes and ignores a stale replay', async () => {
    const id = await createJob();
    await prisma.job.update({ where: { id }, data: { status: 'on_hold', version: 3 } });
    expect(await emit(id, 'job.status_changed')).toBe('indexed');
    expect((await read(id))?.source).toMatchObject({ status: 'on_hold' });

    // An older document arriving late must not overwrite the newer one.
    const current = await read(id);
    const stale = { ...current?.source, status: 'live' } as unknown as JobDocument;
    expect(await index.put(stale, 2)).toBe('stale');
    expect((await read(id))?.source).toMatchObject({ status: 'on_hold' });
  });

  it('removes a deleted job from the index', async () => {
    const id = await createJob();
    await emit(id);
    await prisma.job.update({ where: { id }, data: { deletedAt: new Date(), version: 2 } });
    expect(await emit(id)).toBe('removed');
    expect(await read(id)).toBeNull();
  });
});
