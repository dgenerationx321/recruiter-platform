import { createHash } from 'node:crypto';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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
import type { Queue } from 'bullmq';
import Redis from 'ioredis';
import { parseWorkerEnv, type WorkerEnv } from '../src/config/env';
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

const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 1)]);

describe('Voice interviews (e2e)', () => {
  let env: WorkerEnv;
  let app: INestApplication;
  let prisma: PrismaClient;
  let redis: Redis;
  let s3: S3Client;
  let queue: Queue;
  let orgId: string;
  let voiceId: string;
  const answerIds: string[] = [];

  beforeAll(async () => {
    env = parseWorkerEnv({ ...process.env, OUTBOX_POLL_MS: '200', STT_PROVIDER: 'none' });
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
    const clientOrgId = newId();
    await prisma.organization.create({ data: { id: clientOrgId, type: 'client', name: 'Acme' } });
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
    await prisma.candidate.create({ data: { id: candidateId, orgId, source: 'manual' } });
    const applicationId = newId();
    await prisma.application.create({
      data: {
        id: applicationId,
        orgId,
        jobId,
        candidateId,
        clientOrgId,
        source: 'sourced',
        stage: 'shortlisted',
      },
    });
    voiceId = newId();
    await prisma.voiceInterview.create({
      data: {
        id: voiceId,
        orgId,
        applicationId,
        tokenHash: createHash('sha256').update(voiceId).digest('hex'),
        tokenEnc: 'x',
        status: 'completed',
        completedAt: new Date(),
        questions: ['Tell us about yourself.', 'Why this role?'],
        expiresAt: new Date(Date.now() + 86_400_000),
        createdBy: newId(),
      },
    });
    for (const [i, seconds] of [75, 6].entries()) {
      const fileId = newId();
      const key = `voice/${voiceId}/${fileId}.webm`;
      await s3.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, Body: WEBM }));
      const answerId = newId();
      await prisma.storedFile.create({
        data: {
          id: fileId,
          orgId,
          bucket: env.S3_BUCKET,
          key,
          originalName: 'answer.webm',
          mime: 'audio/webm',
          size: WEBM.length,
          checksum: createHash('sha256').update(WEBM).digest('hex'),
          ownerType: 'voice_answer',
          ownerId: answerId,
        },
      });
      await prisma.voiceAnswer.create({
        data: {
          id: answerId,
          voiceInterviewId: voiceId,
          questionNo: i + 1,
          fileId,
          durationSec: seconds,
        },
      });
      answerIds.push(answerId);
    }

    const moduleRef = await Test.createTestingModule({
      imports: [WorkerModule.register(env)],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableShutdownHooks();
    await app.init();
    queue = app.get<Queue>(getQueueToken(QUEUES.screening));
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await redis.quit();
    s3.destroy();
  });

  async function emit(eventType: EventType, payload: object) {
    const event = await prisma.outboxEvent.create({
      data: { eventType, aggregateType: 'voice', aggregateId: voiceId, payload },
    });
    return waitFor(async () => {
      const job = await queue.getJob(`outbox-${event.id.toString()}`);
      return job && (await job.isCompleted()) && job.returnvalue != null
        ? (job.returnvalue as string)
        : undefined;
    });
  }

  it('scans each recording and, with no speech service, keeps it for listening', async () => {
    expect(await emit('voice.answer_uploaded', { v: 1, answerId: answerIds[0] })).toBe(
      'unavailable',
    );
    const first = await prisma.voiceAnswer.findUniqueOrThrow({ where: { id: answerIds[0] } });
    expect(first).toMatchObject({ transcriptStatus: 'unavailable', transcript: null });
    // Scanned (skipped locally), so our team can listen.
    expect(
      (await prisma.storedFile.findUniqueOrThrow({ where: { id: first.fileId } })).scanStatus,
    ).toBe('skipped');
    // One answer still waits: no assessment yet.
    expect(
      (await prisma.voiceInterview.findUniqueOrThrow({ where: { id: voiceId } })).assessment,
    ).toBeNull();
  });

  it('assesses once every answer is settled, without inventing scores', async () => {
    await emit('voice.answer_uploaded', { v: 1, answerId: answerIds[1] });
    const voice = await prisma.voiceInterview.findUniqueOrThrow({ where: { id: voiceId } });
    expect(voice.assessmentMode).toBe('rules');
    expect(voice.assessment).toMatchObject({
      communication: null,
      relevance: null,
      recommendation: 'review',
      concerns: ['Some answers are very short.'],
    });
    // A late completion event changes nothing.
    expect(await emit('voice.completed', { v: 1, voiceInterviewId: voiceId })).toBe('skipped');
  });
});
