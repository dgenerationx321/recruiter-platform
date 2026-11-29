import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from './tokens';

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  /** Seconds until the window resets. */
  retryAfterSeconds: number;
}

/**
 * Fixed-window counters in Redis (NFR Security: rate limiting on auth and public APIs).
 * Keys are namespaced `rl:<name>:<subject>`; callers pass already-normalised subjects.
 */
@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts one hit; `allowed` is false once `limit` hits happened inside the window. */
  async hit(
    name: string,
    subject: string,
    limit: number,
    windowSeconds: number,
  ): Promise<RateLimitResult> {
    const key = this.key(name, subject);
    const results = await this.redis
      .multi()
      .incr(key)
      .expire(key, windowSeconds, 'NX')
      .ttl(key)
      .exec();
    const count = Number(results?.[0]?.[1] ?? 0);
    const ttl = Number(results?.[2]?.[1] ?? windowSeconds);
    return { allowed: count <= limit, count, retryAfterSeconds: Math.max(ttl, 1) };
  }

  /** Reads the counter without counting a hit. */
  async peek(name: string, subject: string, limit: number): Promise<RateLimitResult> {
    const key = this.key(name, subject);
    const [count, ttl] = await Promise.all([this.redis.get(key), this.redis.ttl(key)]);
    const value = Number(count ?? 0);
    return { allowed: value < limit, count: value, retryAfterSeconds: Math.max(ttl, 1) };
  }

  async reset(name: string, subject: string): Promise<void> {
    await this.redis.del(this.key(name, subject));
  }

  private key(name: string, subject: string): string {
    return `rl:${name}:${subject}`;
  }
}
