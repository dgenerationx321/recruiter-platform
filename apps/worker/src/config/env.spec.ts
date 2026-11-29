import { parseWorkerEnv } from './env';

const valid = {
  DATABASE_URL: 'mysql://recruit:recruit@localhost:3307/recruit',
  ELASTICSEARCH_URL: 'http://localhost:9200',
  REDIS_URL: 'redis://localhost:6380',
  APP_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1026',
  SMTP_FROM: 'TalentBridge <no-reply@talentbridge.test>',
  CANDIDATE_APP_URL: 'http://localhost:3000',
  CLIENT_APP_URL: 'http://localhost:3001',
  INTERNAL_APP_URL: 'http://localhost:3002',
};

describe('parseWorkerEnv', () => {
  it('applies defaults', () => {
    expect(parseWorkerEnv(valid)).toMatchObject({
      WORKER_PORT: 4001,
      WORKER_CONCURRENCY: 5,
      OUTBOX_POLL_MS: 1000,
      SMS_PROVIDER: 'log',
      SMTP_SECURE: false,
      LOG_PRETTY: false,
    });
  });

  it('bounds concurrency', () => {
    expect(() => parseWorkerEnv({ ...valid, WORKER_CONCURRENCY: '0' })).toThrow();
    expect(() => parseWorkerEnv({ ...valid, WORKER_CONCURRENCY: '500' })).toThrow();
  });

  it('requires a 32-byte encryption key', () => {
    expect(() => parseWorkerEnv({ ...valid, APP_ENCRYPTION_KEY: 'c2hvcnQ=' })).toThrow();
  });

  it('never pretty-prints in production', () => {
    expect(
      parseWorkerEnv({ ...valid, NODE_ENV: 'production', LOG_PRETTY: 'true' }).LOG_PRETTY,
    ).toBe(false);
  });
});
