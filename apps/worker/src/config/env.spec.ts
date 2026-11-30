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
  S3_ENDPOINT: 'http://localhost:9010',
  S3_REGION: 'us-east-1',
  S3_ACCESS_KEY: 'key',
  S3_SECRET_KEY: 'secret',
  S3_BUCKET: 'recruit-files',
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
      parseWorkerEnv({
        ...valid,
        NODE_ENV: 'production',
        LOG_PRETTY: 'true',
        FILE_SCAN_MODE: 'clamav',
      }).LOG_PRETTY,
    ).toBe(false);
  });

  it('requires virus scanning in production', () => {
    expect(() => parseWorkerEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/FILE_SCAN_MODE/);
    expect(parseWorkerEnv(valid).FILE_SCAN_MODE).toBe('off');
  });

  it('picks the AI provider from the key unless set', () => {
    expect(parseWorkerEnv(valid).AI_PROVIDER).toBe('rules');
    // An empty line in .env counts as unset.
    expect(parseWorkerEnv({ ...valid, AI_PROVIDER: '', ANTHROPIC_API_KEY: '' }).AI_PROVIDER).toBe(
      'rules',
    );
    expect(parseWorkerEnv({ ...valid, ANTHROPIC_API_KEY: 'sk-test' }).AI_PROVIDER).toBe(
      'anthropic',
    );
    expect(
      parseWorkerEnv({ ...valid, ANTHROPIC_API_KEY: 'sk-test', AI_PROVIDER: 'rules' }).AI_PROVIDER,
    ).toBe('rules');
    expect(() => parseWorkerEnv({ ...valid, AI_PROVIDER: 'anthropic' })).toThrow(
      /ANTHROPIC_API_KEY/,
    );
  });
});
