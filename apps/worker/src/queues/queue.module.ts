import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ENV } from '@recruit/server-core';
import type { DefaultJobOptions } from 'bullmq';
import type { WorkerEnv } from '../config/env';
import { redisOptionsFromUrl } from './redis-options';

/**
 * Retry policy every queue starts from (NFR Background jobs, docs/prd.md §8): exponential
 * backoff, and failed jobs kept for a week so the dead-letter admin view can show and retry them.
 */
export const DEFAULT_JOB_OPTIONS: DefaultJobOptions = {
  attempts: 5,
  backoff: { type: 'exponential', delay: 2_000 },
  removeOnComplete: { age: 24 * 60 * 60, count: 1_000 },
  removeOnFail: { age: 7 * 24 * 60 * 60 },
};

/**
 * Shared BullMQ connection. Queues and processors are registered by the feature modules that
 * own them (outbox relay, parsing, scoring, notifications, indexing) in later phases.
 */
@Module({
  imports: [
    BullModule.forRootAsync({
      inject: [ENV],
      useFactory: (env: WorkerEnv) => ({
        connection: redisOptionsFromUrl(env.REDIS_URL),
        prefix: 'recruit',
        defaultJobOptions: DEFAULT_JOB_OPTIONS,
      }),
    }),
  ],
})
export class QueueModule {}
