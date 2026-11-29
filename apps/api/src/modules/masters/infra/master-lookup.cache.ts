import { Inject, Injectable, Logger } from '@nestjs/common';
import type { MasterLookupQuery, MasterOption, MasterType } from '@recruit/contracts';
import type Redis from 'ioredis';
import { REDIS } from '../../../infra/tokens';

const TTL_SECONDS = 600;

/**
 * Redis cache for typeahead results. Each type has a generation counter that every write bumps,
 * so stale entries are never read again and simply expire. A Redis outage only costs speed:
 * reads fall through to MySQL.
 */
@Injectable()
export class MasterLookupCache {
  private readonly logger = new Logger(MasterLookupCache.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async get(type: MasterType, query: MasterLookupQuery): Promise<MasterOption[] | null> {
    try {
      const raw = await this.redis.get(await this.key(type, query));
      return raw ? (JSON.parse(raw) as MasterOption[]) : null;
    } catch (error) {
      this.logger.warn(`Lookup cache read failed: ${(error as Error).message}`);
      return null;
    }
  }

  async set(type: MasterType, query: MasterLookupQuery, options: MasterOption[]): Promise<void> {
    try {
      await this.redis.set(await this.key(type, query), JSON.stringify(options), 'EX', TTL_SECONDS);
    } catch (error) {
      this.logger.warn(`Lookup cache write failed: ${(error as Error).message}`);
    }
  }

  /** Call after the write commits. */
  async invalidate(type: MasterType): Promise<void> {
    try {
      await this.redis.incr(this.generationKey(type));
    } catch (error) {
      // Entries expire within TTL_SECONDS anyway.
      this.logger.warn(`Lookup cache invalidation failed: ${(error as Error).message}`);
    }
  }

  private generationKey(type: MasterType): string {
    return `masters:gen:${type}`;
  }

  private async key(type: MasterType, query: MasterLookupQuery): Promise<string> {
    const generation = (await this.redis.get(this.generationKey(type))) ?? '0';
    const { q, kind, parentId, category, limit } = query;
    const parts = [q.toLowerCase(), kind ?? '', parentId ?? '', category ?? '', String(limit)];
    return `masters:lookup:${type}:${generation}:${parts.join('|')}`;
  }
}
