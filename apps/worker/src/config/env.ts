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
    /** How often webhook deliveries that failed are tried again. */
    WEBHOOK_RETRY_POLL_MS: z.coerce.number().int().min(100).max(600_000).default(30_000),
    /**
     * Lets webhooks reach private and loopback addresses (an in-house CRM, or tests). Off by
     * default: a webhook URL must not become a way into our own network (SSRF).
     */
    WEBHOOK_ALLOW_PRIVATE_URLS: booleanFlagSchema.default(false),

    /**
     * Speech-to-text for voice interviews. "none" keeps the recordings for people to listen to;
     * "deepgram" transcribes them (needs DEEPGRAM_API_KEY).
     */
    STT_PROVIDER: z.enum(['none', 'deepgram']).default('none'),
    DEEPGRAM_API_KEY: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    DEEPGRAM_API_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** FR-PLT-08: the same calendar app credentials as the API, to refresh tokens. */
    GOOGLE_CALENDAR_CLIENT_ID: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_CALENDAR_CLIENT_SECRET: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    MICROSOFT_CALENDAR_CLIENT_ID: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    MICROSOFT_CALENDAR_CLIENT_SECRET: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_CALENDAR_API_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_OAUTH_TOKEN_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** How often due tasks and upcoming interviews are checked for reminders. */
    REMINDER_POLL_MS: z.coerce.number().int().min(100).max(600_000).default(60_000),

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

    /** Object storage, read to scan and parse uploads (same bucket as the API). */
    S3_ENDPOINT: urlWithProtocol('http', 'https'),
    S3_REGION: z.string().min(1),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(1),
    S3_BUCKET: z.string().min(3),
    S3_FORCE_PATH_STYLE: booleanFlagSchema.default(false),

    /**
     * Virus scanning of uploads. "off" marks files as skipped and is for local development only;
     * production must use ClamAV (clamd over TCP).
     */
    FILE_SCAN_MODE: z.enum(['off', 'clamav']).default('off'),
    CLAMAV_HOST: z.string().min(1).default('localhost'),
    CLAMAV_PORT: portSchema.default(3310),

    /**
     * AI provider for resume parsing. "anthropic" needs ANTHROPIC_API_KEY; "rules" is a local
     * extractor (email, phone, name, master skills) for development and tests without a key.
     * Left unset, it is anthropic when a key is present, otherwise rules.
     */
    AI_PROVIDER: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.enum(['anthropic', 'rules']).optional(),
    ),
    ANTHROPIC_API_KEY: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** Small model for parsing (docs/roadmap.md §15.2). */
    AI_RESUME_PARSE_MODEL: z.string().min(1).default('claude-haiku-5-5'),
    /** Mid model for rubrics and scoring (docs/prd.md §6.1). */
    AI_SCREENING_MODEL: z.string().min(1).default('claude-sonnet-5-5'),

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
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.FILE_SCAN_MODE === 'off') {
      ctx.addIssue({
        code: 'custom',
        path: ['FILE_SCAN_MODE'],
        message: 'must be clamav in production',
      });
    }
    if (env.STT_PROVIDER === 'deepgram' && !env.DEEPGRAM_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['DEEPGRAM_API_KEY'],
        message: 'is required when STT_PROVIDER=deepgram',
      });
    }
    if (env.AI_PROVIDER === 'anthropic' && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANTHROPIC_API_KEY'],
        message: 'is required when AI_PROVIDER=anthropic',
      });
    }
  })
  .transform((env) => ({
    ...env,
    LOG_PRETTY: env.LOG_PRETTY && env.NODE_ENV !== 'production',
    AI_PROVIDER: env.AI_PROVIDER ?? (env.ANTHROPIC_API_KEY ? 'anthropic' : 'rules'),
  }));

export type WorkerEnv = z.infer<typeof workerEnvSchema>;

export function parseWorkerEnv(source: NodeJS.ProcessEnv = process.env): WorkerEnv {
  return parseEnv(workerEnvSchema, source);
}
