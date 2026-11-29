import { EnvValidationError } from '@recruit/server-core';
import { parseApiEnv } from './env';

const valid = {
  DATABASE_URL: 'mysql://recruit:recruit@localhost:3307/recruit',
  REDIS_URL: 'redis://localhost:6380',
  ELASTICSEARCH_URL: 'http://localhost:9200',
  S3_ENDPOINT: 'http://localhost:9010',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'secret',
  S3_BUCKET: 'recruit-files',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
};

describe('parseApiEnv', () => {
  it('applies defaults', () => {
    const env = parseApiEnv(valid);
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      LOG_LEVEL: 'info',
      LOG_PRETTY: false,
      API_PORT: 4000,
      CORS_ORIGINS: [],
      API_DOCS_ENABLED: false,
      S3_FORCE_PATH_STYLE: false,
      COOKIE_SECURE: true,
      AUTH_MFA_REQUIRED: true,
      AUTH_TOTP_ISSUER: 'TalentBridge',
    });
    expect(env.COOKIE_DOMAIN).toBeUndefined();
  });

  it('cannot switch off 2FA or Secure cookies in production', () => {
    const env = parseApiEnv({
      ...valid,
      NODE_ENV: 'production',
      AUTH_MFA_REQUIRED: 'false',
      COOKIE_SECURE: 'false',
    });
    expect(env.AUTH_MFA_REQUIRED).toBe(true);
    expect(env.COOKIE_SECURE).toBe(true);
  });

  it('rejects weak auth secrets', () => {
    expect(() => parseApiEnv({ ...valid, JWT_ACCESS_SECRET: 'short' })).toThrow(EnvValidationError);
    expect(() => parseApiEnv({ ...valid, APP_ENCRYPTION_KEY: 'c2hvcnQ=' })).toThrow(
      EnvValidationError,
    );
  });

  it('never enables pretty logs or Swagger in production', () => {
    const env = parseApiEnv({
      ...valid,
      NODE_ENV: 'production',
      LOG_PRETTY: 'true',
      API_DOCS_ENABLED: 'true',
    });
    expect(env.LOG_PRETTY).toBe(false);
    expect(env.API_DOCS_ENABLED).toBe(false);
  });

  it('rejects a non-MySQL DATABASE_URL and missing storage settings', () => {
    const { S3_BUCKET: _omit, ...rest } = valid;
    expect(() => parseApiEnv({ ...rest, DATABASE_URL: 'postgres://x@y/z' })).toThrow(
      EnvValidationError,
    );
    try {
      parseApiEnv({ ...rest, DATABASE_URL: 'postgres://x@y/z' });
    } catch (error) {
      const keys = (error as EnvValidationError).problems.map((p) => p.split(':')[0]);
      expect(keys).toEqual(expect.arrayContaining(['DATABASE_URL', 'S3_BUCKET']));
    }
  });
});
