import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../../../infra/tokens';
import { SESSION_POLICY } from '../domain/auth-policy';

/**
 * Access tokens are stateless for 15 minutes. To make logout, logout-all and deactivation take
 * effect at once, revoked session IDs are kept in Redis for one access-token lifetime and the
 * auth guard rejects tokens that carry them.
 */
@Injectable()
export class RevokedSessions {
  private readonly logger = new Logger(RevokedSessions.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async add(sessionIds: string[]): Promise<void> {
    if (sessionIds.length === 0) return;
    const pipeline = this.redis.pipeline();
    for (const id of sessionIds) {
      pipeline.set(this.key(id), '1', 'EX', SESSION_POLICY.accessTokenSeconds + 60);
    }
    await pipeline.exec().catch((error: Error) => {
      this.logger.error(`Could not record revoked sessions: ${error.message}`);
    });
  }

  /**
   * Fails open when Redis is unreachable: the token is still signed and at most 15 minutes old,
   * and refusing every request during a Redis outage would take the whole platform down.
   */
  async isRevoked(sessionId: string): Promise<boolean> {
    try {
      return (await this.redis.exists(this.key(sessionId))) === 1;
    } catch (error) {
      this.logger.warn(`Revocation check skipped: ${(error as Error).message}`);
      return false;
    }
  }

  private key(sessionId: string): string {
    return `revoked:sid:${sessionId}`;
  }
}
