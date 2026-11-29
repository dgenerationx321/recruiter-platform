import {
  booleanFlagSchema,
  logLevelSchema,
  nodeEnvSchema,
  parseEnv,
  portSchema,
  urlWithProtocol,
} from '@recruit/server-core';
import { z } from 'zod';

export const workerEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: logLevelSchema,
    LOG_PRETTY: booleanFlagSchema.default(false),

    /** Serves only /health/live and /health/ready, for the orchestrator. */
    WORKER_PORT: portSchema.default(4001),
    /** Default concurrency per queue processor; individual queues may override. */
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),

    DATABASE_URL: urlWithProtocol('mysql'),
    REDIS_URL: urlWithProtocol('redis', 'rediss'),
  })
  .transform((env) => ({
    ...env,
    LOG_PRETTY: env.LOG_PRETTY && env.NODE_ENV !== 'production',
  }));

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
