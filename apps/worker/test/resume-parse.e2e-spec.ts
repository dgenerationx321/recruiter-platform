import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Client } from '@elastic/elasticsearch';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { newId, QUEUES } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv, type WorkerEnv } from '../src/config/env';
import { CandidateIndex } from '../src/modules/search';
import { WorkerModule } from '../src/worker.module';
import { textPdf } from './support/pdf';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 20_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const RESUME = [
  'RIYA SHARMA',
  'Senior Java Developer',
  'riya.sharma@example.com | +91 98765 43210 | Pune',
  'Summary',
  '6 years of professional experience building Spring Boot services in Java.',
  'Skills: Java, Spring Boot, Kafka, Docker',
];

describe('Resume parsing (e2e)', () => {
  let env: WorkerEnv;
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let es: Client;
  let s3: S3Client;
  let parseQueue: Queue;
  let indexQueue: Queue;
  let index: CandidateIndex;
  let orgId: string;
  let java: bigint;

  beforeAll(async () => {
    env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200' });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    es = new Client({ node: env.ELASTICSEARCH_URL });
    s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    });
    await resetDatabase(prisma);
    await redis.flushdb();
    await es.indices.delete({ index: 'test_candidates_v1', ignore_unavailable: true });
    orgId = (await seedReferenceData(prisma)).platformOrgId;
    java = (await prisma.skill.findFirstOrThrow({ where: { slug: 'java' } })).id;

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    parseQueue = app.get<Queue>(getQueueToken(QUEUES.resumeParse));
    indexQueue = app.get<Queue>(getQueueToken(QUEUES.searchIndex));
    index = app.get(CandidateIndex);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    await es.close();
    s3.destroy();
  });

  async function candidate(data: Record<string, unknown> = {}): Promise<string> {
    const id = newId();
    await prisma.candidate.create({
      data: { id, orgId, source: 'manual', fullName: null, ...data },
    });
    return id;
  }

  /** Puts a file in the bucket and queues it as the API would. Returns the document id. */
  async function upload(
    candidateId: string,
    bytes: Buffer,
    applyMode: 'fill' | 'suggest' = 'fill',
  ): Promise<string> {
    const fileId = newId();
    const documentId = newId();
    const key = `resumes/${candidateId}/${fileId}.pdf`;
    await s3.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: bytes,
        ContentType: 'application/pdf',
      }),
    );
    await prisma.storedFile.create({
      data: {
        id: fileId,
        orgId,
        bucket: env.S3_BUCKET,
        key,
        originalName: 'resume.pdf',
        mime: 'application/pdf',
        size: bytes.length,
        checksum: createHash('sha256').update(bytes).digest('hex'),
        ownerType: 'candidate_document',
        ownerId: documentId,
      },
    });
    await prisma.candidateDocument.create({
      data: { id: documentId, candidateId, fileId, isPrimary: true, applyMode },
    });
    return documentId;
  }

  async function parse(documentId: string, candidateId: string): Promise<string> {
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'resume.uploaded',
        aggregateType: 'candidate_document',
        aggregateId: documentId,
        payload: { v: 1, documentId, candidateId },
      },
    });
    return waitFor(async () => {
      const job = await parseQueue.getJob(`outbox-${event.id.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
  }

  const indexed = async (id: string) => {
    await es.indices.refresh({ index: index.alias });
    const res = await es.get<Record<string, unknown>>(
      { index: index.alias, id },
      { ignore: [404] },
    );
    return res.found ? res._source : undefined;
  };

  it('scans, parses and fills the empty fields of a profile our team uploaded', async () => {
    const id = await candidate({ fullName: 'Riya S.', currentTitle: 'Developer' });
    const documentId = await upload(id, textPdf(RESUME));
    expect(await parse(documentId, id)).toBe('parsed');

    const doc = await prisma.candidateDocument.findUniqueOrThrow({
      where: { id: documentId },
      include: { file: true },
    });
    expect(doc).toMatchObject({ parseStatus: 'parsed', file: { scanStatus: 'skipped' } });
    expect(doc.textContent).toContain('Spring Boot services');
    expect(doc.parsedData).toMatchObject({
      v: 1,
      resume: {
        email: 'riya.sharma@example.com',
        phone: '+919876543210',
        totalExperienceMonths: 72,
      },
      skillMatches: expect.arrayContaining([{ name: 'Java', skillId: java.toString() }]),
    });

    const row = await prisma.candidate.findUniqueOrThrow({
      where: { id },
      include: { skills: true },
    });
    // Typed values stay; empty ones are filled.
    expect(row).toMatchObject({
      fullName: 'Riya S.',
      currentTitle: 'Developer',
      email: 'riya.sharma@example.com',
      phone: '+919876543210',
      totalExpMonths: 72,
      version: 2,
    });
    expect(row.skills.map((s) => s.skillId)).toContain(java);
    expect(row.profileScore).toBeGreaterThan(0);

    const run = await prisma.aiRun.findFirstOrThrow({ where: { entityId: documentId } });
    expect(run).toMatchObject({
      feature: 'resume_parse',
      provider: 'rules',
      promptVersion: 'resume-parse@1',
      status: 'succeeded',
    });

    // The parse announces itself, and the search index picks the profile up.
    const source = await waitFor(() => indexed(id));
    expect(source).toMatchObject({
      currentTitle: 'Developer',
      totalExpMonths: 72,
      skills: expect.arrayContaining(['Java', 'Spring Boot']),
    });
    expect(JSON.stringify(source)).not.toContain('riya.sharma@example.com');
    expect(String(source.resumeText)).toContain('Kafka');
  });

  it('reuses the parse of an identical resume instead of paying again', async () => {
    const id = await candidate({ email: 'someone.else@example.com' });
    const documentId = await upload(id, textPdf(RESUME));
    const runsBefore = await prisma.aiRun.count();
    expect(await parse(documentId, id)).toBe('reused');
    expect(await prisma.aiRun.count()).toBe(runsBefore);
    // Riya's email and phone belong to the first candidate: not copied, flagged instead.
    const row = await prisma.candidate.findUniqueOrThrow({ where: { id } });
    expect(row.email).toBe('someone.else@example.com');
    expect(row.phone).toBeNull();
    const first = await prisma.candidate.findFirstOrThrow({
      where: { email: 'riya.sharma@example.com' },
    });
    expect(row.possibleDuplicateOfId).toBe(first.id);
  });

  it('leaves the profile alone for a candidate upload, which waits for them to confirm', async () => {
    const id = await candidate({ source: 'self' });
    const documentId = await upload(
      id,
      textPdf(['Arjun Menon', 'arjun.menon@example.com', '3 years of experience in Java']),
      'suggest',
    );
    expect(await parse(documentId, id)).toBe('parsed');
    const row = await prisma.candidate.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({ fullName: null, email: null, totalExpMonths: null, version: 1 });
    expect(
      (await prisma.candidateDocument.findUniqueOrThrow({ where: { id: documentId } })).parsedData,
    ).toMatchObject({ resume: { fullName: 'Arjun Menon', totalExperienceMonths: 36 } });
  });

  it('marks files without a text layer, and broken files, as failed with a reason', async () => {
    const id = await candidate();
    const blank = await upload(id, textPdf([]));
    expect(await parse(blank, id)).toBe('failed');
    expect(
      await prisma.candidateDocument.findUniqueOrThrow({ where: { id: blank } }),
    ).toMatchObject({
      parseStatus: 'failed',
      parseError: expect.stringContaining('scanned image'),
    });

    const broken = await upload(id, Buffer.from('%PDF-1.4 this is not really a pdf'));
    expect(await parse(broken, id)).toBe('failed');
    expect(
      await prisma.candidateDocument.findUniqueOrThrow({ where: { id: broken } }),
    ).toMatchObject({ parseError: expect.stringContaining('could not be opened') });
  });

  it('keeps hidden profiles out of the index', async () => {
    const id = await candidate({ fullName: 'Hidden Person', visibility: 'hidden' });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'candidate.updated',
        aggregateType: 'candidate',
        aggregateId: id,
        payload: { v: 1, candidateId: id },
      },
    });
    const result = await waitFor(async () => {
      const job = await indexQueue.getJob(`outbox-${event.id.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    expect(result).toBe('removed');
    expect(await indexed(id)).toBeUndefined();
  });
});
