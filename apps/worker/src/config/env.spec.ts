import { parseWorkerEnv } from './env';

const valid = {
  DATABASE_URL: 'mysql://recruit:recruit@localhost:3307/recruit',
  REDIS_URL: 'redis://localhost:6380',
};

describe('parseWorkerEnv', () => {
  it('applies defaults', () => {
    expect(parseWorkerEnv(valid)).toMatchObject({
      WORKER_PORT: 4001,
      WORKER_CONCURRENCY: 5,
      LOG_PRETTY: false,
    });
  });

  it('bounds concurrency', () => {
    expect(() => parseWorkerEnv({ ...valid, WORKER_CONCURRENCY: '0' })).toThrow();
    expect(() => parseWorkerEnv({ ...valid, WORKER_CONCURRENCY: '500' })).toThrow();
  });

  it('never pretty-prints in production', () => {
    expect(
      parseWorkerEnv({ ...valid, NODE_ENV: 'production', LOG_PRETTY: 'true' }).LOG_PRETTY,
    ).toBe(false);
  });
});
