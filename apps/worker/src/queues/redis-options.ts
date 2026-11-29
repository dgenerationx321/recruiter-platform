import type { RedisOptions } from 'ioredis';

/**
 * Converts a redis:// or rediss:// URL into ioredis options for BullMQ.
 * BullMQ needs `maxRetriesPerRequest: null` on worker connections so blocking commands
 * are not cut off while Redis restarts.
 */
export function redisOptionsFromUrl(redisUrl: string): RedisOptions {
  const url = new URL(redisUrl);
  const db = url.pathname.replace(/^\//, '');
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 6379,
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ...(db ? { db: Number(db) } : {}),
    ...(url.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
  };
}
