import { redisOptionsFromUrl } from './redis-options';

describe('redisOptionsFromUrl', () => {
  it('parses a plain local URL', () => {
    expect(redisOptionsFromUrl('redis://localhost:6380')).toEqual({
      host: 'localhost',
      port: 6380,
      maxRetriesPerRequest: null,
    });
  });

  it('parses credentials, db index and TLS', () => {
    expect(redisOptionsFromUrl('rediss://default:p%40ss@redis.example.com:25061/2')).toEqual({
      host: 'redis.example.com',
      port: 25061,
      username: 'default',
      password: 'p@ss',
      db: 2,
      tls: {},
      maxRetriesPerRequest: null,
    });
  });
});
