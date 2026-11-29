import { loadWorkspaceEnv } from '@recruit/server-core';
import Redis from 'ioredis';

/**
 * Browser tests share the dev stack. Clear rate-limit counters and cached settings so earlier
 * local runs cannot lock this one out; nothing else in Redis is touched.
 */
export default async function globalSetup(): Promise<void> {
  loadWorkspaceEnv();
  const redis = new Redis(process.env.REDIS_URL as string);
  try {
    for (const pattern of ['rl:*', 'settings:*']) {
      const keys = await redis.keys(pattern);
      if (keys.length > 0) await redis.del(...keys);
    }
  } finally {
    await redis.quit();
  }
}
