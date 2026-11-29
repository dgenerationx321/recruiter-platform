import { z } from 'zod';
import {
  booleanFlagSchema,
  commaListSchema,
  EnvValidationError,
  parseEnv,
  portSchema,
  urlWithProtocol,
} from './parse-env';

describe('parseEnv', () => {
  const schema = z.object({
    PORT: portSchema,
    DATABASE_URL: urlWithProtocol('mysql'),
    FEATURE_X: booleanFlagSchema.default(false),
    ORIGINS: commaListSchema,
  });

  it('returns typed, coerced values', () => {
    const env = parseEnv(schema, {
      PORT: '4000',
      DATABASE_URL: 'mysql://u:p@localhost:3306/db',
      FEATURE_X: 'false',
      ORIGINS: 'http://a.test, http://b.test,',
    });
    expect(env).toEqual({
      PORT: 4000,
      DATABASE_URL: 'mysql://u:p@localhost:3306/db',
      FEATURE_X: false,
      ORIGINS: ['http://a.test', 'http://b.test'],
    });
  });

  it('lists every problem by variable name without echoing values', () => {
    const secret = 'postgres://admin:SuperSecret@db/x';
    let error: unknown;
    try {
      parseEnv(schema, { PORT: 'abc', DATABASE_URL: secret, ORIGINS: 'x' });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(EnvValidationError);
    const { problems, message } = error as EnvValidationError;
    expect(problems.map((p) => p.split(':')[0])).toEqual(['PORT', 'DATABASE_URL']);
    expect(message).not.toContain('SuperSecret');
  });
});

describe('booleanFlagSchema', () => {
  it.each([
    ['true', true],
    ['1', true],
    ['false', false],
    ['0', false],
  ])('%s → %s', (input, expected) => {
    expect(booleanFlagSchema.parse(input)).toBe(expected);
  });

  it('rejects anything else', () => {
    expect(booleanFlagSchema.safeParse('yes').success).toBe(false);
  });
});
