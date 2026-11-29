import { z } from 'zod';

export class EnvValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid environment configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

/**
 * Validates environment variables against a Zod schema and returns the typed result.
 * Only variable names and rule messages are reported, never values, so secrets do not leak into logs.
 */
export function parseEnv<TSchema extends z.ZodType>(
  schema: TSchema,
  source: NodeJS.ProcessEnv = process.env,
): z.infer<TSchema> {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const key = issue.path.join('.') || '(root)';
    return `${key}: ${issue.message}`;
  });
  throw new EnvValidationError(problems);
}

export const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');

export const logLevelSchema = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  .default('info');

export const portSchema = z.coerce.number().int().min(1).max(65_535);

/** "true" / "false" / "1" / "0" → boolean. Plain z.coerce.boolean() treats "false" as true. */
export const booleanFlagSchema = z
  .enum(['true', 'false', '1', '0'])
  .transform((value) => value === 'true' || value === '1');

/** "a, b,c" → ["a", "b", "c"] */
export const commaListSchema = z.string().transform((value) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);

/** A URL whose scheme is one of `protocols`, e.g. urlWithProtocol('mysql') for DATABASE_URL. */
export function urlWithProtocol(...protocols: string[]) {
  return z.url().refine((value) => protocols.includes(new URL(value).protocol.replace(/:$/, '')), {
    message: `must be a ${protocols.map((p) => `${p}://`).join(' or ')} URL`,
  });
}
