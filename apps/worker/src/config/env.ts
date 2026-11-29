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
    /** How often the outbox relay looks for new events. */
    OUTBOX_POLL_MS: z.coerce.number().int().min(100).max(60_000).default(1_000),

    DATABASE_URL: urlWithProtocol('mysql'),
    ELASTICSEARCH_URL: urlWithProtocol('http', 'https'),
    /** Prepended to index and alias names, so e2e runs never touch the dev indices. */
    ELASTICSEARCH_INDEX_PREFIX: z
      .string()
      .regex(/^[a-z0-9_-]*$/, 'lower-case letters, digits, - and _ only')
      .default(''),
    REDIS_URL: urlWithProtocol('redis', 'rediss'),
    /** Same key as the API: decrypts one-time codes and link secrets for delivery. */
    APP_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded'),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: portSchema,
    SMTP_SECURE: booleanFlagSchema.default(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().min(3),
    /**
     * "log" writes SMS to the worker log (codes are shown only outside production). A real
     * provider is added once one is chosen; SMS sign-in is off unless an admin enables it.
     */
    SMS_PROVIDER: z.enum(['log']).default('log'),

    CANDIDATE_APP_URL: urlWithProtocol('http', 'https'),
    CLIENT_APP_URL: urlWithProtocol('http', 'https'),
    INTERNAL_APP_URL: urlWithProtocol('http', 'https'),
  })
  .transform((env) => ({
    ...env,
    LOG_PRETTY: env.LOG_PRETTY && env.NODE_ENV !== 'production',
  }));

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
