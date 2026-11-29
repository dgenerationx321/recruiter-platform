import { Injectable } from '@nestjs/common';
import type { SessionSummary } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { AuthRepository } from '../infra/auth.repository';

/** FR-PLT-01 session list: the signed-in user's active sessions (devices). */
@Injectable()
export class ListSessionsUseCase {
  constructor(private readonly repository: AuthRepository) {}

  async execute(): Promise<SessionSummary[]> {
    const actor = RequestContext.requireActor();
    const sessions = await this.repository.activeSessions(actor.userId, new Date());
    return sessions.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      createdAt: s.createdAt.toISOString(),
      lastUsedAt: s.lastUsedAt.toISOString(),
      current: s.id === actor.sessionId,
    }));
  }
}
