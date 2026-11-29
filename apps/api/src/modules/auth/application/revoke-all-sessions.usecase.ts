import { Injectable } from '@nestjs/common';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';

/** FR-PLT-01 logout-all: ends every session of the user, including this one. */
@Injectable()
export class RevokeAllSessionsUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(): Promise<number> {
    const actor = RequestContext.requireActor();
    const ids = await this.repository.transaction(async (tx) => {
      const revoked = await this.sessions.revoke({ userId: actor.userId }, 'logout_all', tx);
      await this.audit.record(
        {
          action: 'auth.sessions.revoked_all',
          entityType: 'user',
          entityId: actor.userId,
          after: { count: revoked.length },
        },
        tx,
      );
      return revoked;
    });
    await this.sessions.afterRevoke(ids);
    return ids.length;
  }
}
