import {
  booleanFlagSchema,
  commaListSchema,
  logLevelSchema,
  nodeEnvSchema,
  parseEnv,
  portSchema,
  urlWithProtocol,
} from '@recruit/server-core';
import { z } from 'zod';

export const apiEnvSchema = z
  .object({
    NODE_ENV: nodeEnvSchema,
    LOG_LEVEL: logLevelSchema,
    LOG_PRETTY: booleanFlagSchema.default(false),

    API_PORT: portSchema.default(4000),
    CORS_ORIGINS: commaListSchema.default([]),
    API_DOCS_ENABLED: booleanFlagSchema.default(false),

    DATABASE_URL: urlWithProtocol('mysql'),
    REDIS_URL: urlWithProtocol('redis', 'rediss'),
    ELASTICSEARCH_URL: urlWithProtocol('http', 'https'),
    /** Same as the worker's: prepended to index and alias names (e2e runs use their own). */
    ELASTICSEARCH_INDEX_PREFIX: z
      .string()
      .regex(/^[a-z0-9_-]*$/, 'lower-case letters, digits, - and _ only')
      .default(''),

    S3_ENDPOINT: urlWithProtocol('http', 'https'),
    S3_REGION: z.string().min(1),
    S3_ACCESS_KEY: z.string().min(1),
    S3_SECRET_KEY: z.string().min(1),
    S3_BUCKET: z.string().min(3),
    S3_FORCE_PATH_STYLE: booleanFlagSchema.default(false),
    /** Host the browser uses for signed download links, when it differs from S3_ENDPOINT. */
    S3_PUBLIC_ENDPOINT: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined))
      .pipe(urlWithProtocol('http', 'https').optional()),

    JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),
    APP_ENCRYPTION_KEY: z
      .string()
      .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64-encoded'),
    COOKIE_DOMAIN: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    COOKIE_SECURE: booleanFlagSchema.default(true),
    AUTH_MFA_REQUIRED: booleanFlagSchema.default(true),
    AUTH_TOTP_ISSUER: z.string().min(1).default('TalentBridge'),

    /**
     * FR-PLT-08: two-way calendar sync. A provider is offered only when its client id and
     * secret are set; CALENDAR_OAUTH_REDIRECT_BASE is this API's public URL, for the callback.
     */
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
    CALENDAR_OAUTH_REDIRECT_BASE: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined))
      .pipe(urlWithProtocol('http', 'https').optional()),
    /**
     * Online invoice payments through Razorpay payment links. Off unless the key id, secret and
     * webhook secret are all set.
     */
    RAZORPAY_KEY_ID: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    RAZORPAY_KEY_SECRET: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    RAZORPAY_WEBHOOK_SECRET: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    RAZORPAY_API_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** Provider URLs, overridable for tests or a proxy; the real ones by default. */
    GOOGLE_CALENDAR_API_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
    GOOGLE_OAUTH_TOKEN_URL: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined)),
  })
  .transform((env) => ({
    ...env,
    // Never pretty-print logs or expose Swagger in production, whatever the flags say.
    LOG_PRETTY: env.LOG_PRETTY && env.NODE_ENV !== 'production',
    API_DOCS_ENABLED: env.API_DOCS_ENABLED && env.NODE_ENV !== 'production',
    // 2FA and Secure cookies cannot be switched off in production.
    AUTH_MFA_REQUIRED: env.AUTH_MFA_REQUIRED || env.NODE_ENV === 'production',
    COOKIE_SECURE: env.COOKIE_SECURE || env.NODE_ENV === 'production',
  }));

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function parseApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  return parseEnv(apiEnvSchema, source);
}
