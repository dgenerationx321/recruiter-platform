import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { Test } from '@nestjs/testing';
import { type ImportKind, newId, QUEUES } from '@recruit/contracts';
import {
  createPrismaClient,
  type PrismaClient,
  resetDatabase,
  seedReferenceData,
} from '@recruit/db';
import type { Queue } from 'bullmq';
import ExcelJS from 'exceljs';
import { zipSync } from 'fflate';
import Redis from 'ioredis';
import { parseWorkerEnv, type WorkerEnv } from '../src/config/env';
import { WorkerModule } from '../src/worker.module';
import { textPdf } from './support/pdf';

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

const resume = (name: string, email: string, phone: string) =>
  textPdf([
    name.toUpperCase(),
    'Backend Engineer',
    `${email} | ${phone} | Pune`,
    'Summary',
    '5 years of professional experience building services in Java and Kafka.',
    'Skills: Java, Kafka, Docker',
  ]);

async function sheet(rows: (string | number | null)[][]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const ws = workbook.addWorksheet('Candidates');
  for (const row of rows) ws.addRow(row);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('Bulk import (e2e)', () => {
  let env: WorkerEnv;
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let s3: S3Client;
  let queue: Queue;
  let orgId: string;
  let java: bigint;
  let pune: bigint;

  beforeAll(async () => {
    env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200' });
    prisma = createPrismaClient({ url: env.DATABASE_URL, connectionLimit: 2 });
    redis = new Redis(env.REDIS_URL);
    s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    });
    await resetDatabase(prisma);
    await redis.flushdb();
    orgId = (await seedReferenceData(prisma)).platformOrgId;
    java = (await prisma.skill.findFirstOrThrow({ where: { slug: 'java' } })).id;
    pune = (await prisma.location.findFirstOrThrow({ where: { name: 'Pune', kind: 'city' } })).id;

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.importsExports));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    s3.destroy();
  });

  /** Stores the file and queues the import as the API would. Resolves when the job is done. */
  async function runImport(kind: ImportKind, bytes: Buffer) {
    const importId = newId();
    const fileId = newId();
    const ext = kind === 'resumes' ? 'zip' : 'xlsx';
    const key = `imports/${fileId}.${ext}`;
    await s3.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: bytes }));
    await prisma.storedFile.create({
      data: {
        id: fileId,
        orgId,
        bucket: env.S3_BUCKET,
        key,
        originalName: `upload.${ext}`,
        mime: 'application/zip',
        size: bytes.length,
        checksum: createHash('sha256').update(bytes).digest('hex'),
        ownerType: 'import_job',
        ownerId: importId,
      },
    });
    await prisma.importJob.create({ data: { id: importId, orgId, kind, fileId } });
    const event = await prisma.outboxEvent.create({
      data: {
        eventType: 'import.requested',
        aggregateType: 'import_job',
        aggregateId: importId,
        payload: { v: 1, importId },
      },
    });
    const outcome = await waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      // A snapshot read just before completion has no return value yet: read again.
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
    const job = await prisma.importJob.findUniqueOrThrow({ where: { id: importId } });
    const rows = await prisma.importRow.findMany({
      where: { importJobId: importId },
      orderBy: { rowNo: 'asc' },
    });
    return { outcome, job, rows };
  }

  it('adds a candidate per resume in a zip, with the parsed profile and the file', async () => {
    const existing = newId();
    await prisma.candidate.create({
      data: { id: existing, orgId, source: 'manual', email: 'arjun@example.com' },
    });
    const zip = Buffer.from(
      zipSync({
        'batch/riya.pdf': resume('Riya Sharma', 'riya@example.com', '+91 98765 43210'),
        'batch/arjun.pdf': resume('Arjun Mehta', 'arjun@example.com', '+91 91234 56789'),
        'batch/readme.txt': new TextEncoder().encode('not a resume'),
        'batch/blank.pdf': textPdf(['']),
      }),
    );

    const { outcome, job, rows } = await runImport('resumes', zip);
    expect(outcome).toBe('completed');
    expect(job).toMatchObject({
      status: 'completed',
      totalRows: 4,
      processedRows: 4,
      createdCount: 1,
      duplicateCount: 1,
      failedCount: 1,
      skippedCount: 1,
    });
    expect(rows.map((r) => [r.label, r.outcome])).toEqual([
      ['Riya Sharma', 'created'],
      ['arjun.pdf', 'duplicate'],
      ['readme.txt', 'skipped'],
      ['blank.pdf', 'failed'],
    ]);
    expect(rows[1]?.candidateId).toBe(existing);

    const riya = await prisma.candidate.findUniqueOrThrow({
      where: { id: rows[0]?.candidateId ?? '' },
      include: { skills: true, documents: { include: { file: true } } },
    });
    expect(riya).toMatchObject({
      source: 'import',
      fullName: 'Riya Sharma',
      email: 'riya@example.com',
      phone: '+919876543210',
      totalExpMonths: 60,
    });
    expect(riya.skills.map((s) => s.skillId)).toContain(java);
    expect(riya.profileScore).toBeGreaterThan(0);
    expect(riya.documents).toHaveLength(1);
    expect(riya.documents[0]).toMatchObject({
      isPrimary: true,
      parseStatus: 'parsed',
      file: { originalName: 'riya.pdf', scanStatus: 'skipped', ownerType: 'candidate_document' },
    });
    // The index hears about the new candidate.
    expect(
      await prisma.outboxEvent.count({
        where: { eventType: 'candidate.created', aggregateId: riya.id },
      }),
    ).toBe(1);
  });

  it('adds candidates from the Excel template and reports rows it cannot use', async () => {
    const xlsx = await sheet([
      ['Full name *', 'Email', 'Phone', 'Experience (years)', 'Current city', 'Skills'],
      ['Neha Gupta', 'neha@example.com', '9811122233', 4, 'Pune', 'Java, Basket weaving'],
      ['No Contact', null, null, 2, null, null],
      ['Riya Again', 'RIYA@example.com', null, null, null, null],
      ['Bad Number', null, '12345', null, null, null],
    ]);

    const { outcome, job, rows } = await runImport('spreadsheet', xlsx);
    expect(outcome).toBe('completed');
    expect(job).toMatchObject({ totalRows: 4, createdCount: 1, duplicateCount: 1, failedCount: 2 });
    expect(rows.map((r) => [r.rowNo, r.label, r.outcome, r.message])).toEqual([
      [2, 'Neha Gupta', 'created', 'Skills not in the skills list: Basket weaving'],
      [3, 'No Contact', 'failed', 'Needs an email or a phone'],
      [4, 'Riya Again', 'duplicate', 'Already in the database (same email or phone)'],
      [5, 'Bad Number', 'failed', 'Phone is not a valid number'],
    ]);
    const neha = await prisma.candidate.findUniqueOrThrow({
      where: { id: rows[0]?.candidateId ?? '' },
      include: { skills: true },
    });
    expect(neha).toMatchObject({
      source: 'import',
      phone: '+919811122233',
      totalExpMonths: 48,
      currentLocationId: pune,
    });
    expect(neha.skills.map((s) => s.skillId)).toEqual([java]);
  });

  it('fails the whole import when the file cannot be read', async () => {
    const { outcome, job, rows } = await runImport('spreadsheet', await sheet([['Name', 'Email']]));
    expect(outcome).toBe('failed');
    expect(job.status).toBe('failed');
    expect(job.error).toMatch(/No header row/);
    expect(rows).toHaveLength(0);
  });
});
