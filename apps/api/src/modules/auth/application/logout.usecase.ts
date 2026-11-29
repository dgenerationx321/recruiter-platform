import { Injectable } from '@nestjs/common';
import { sha256Hex } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';

/** Ends the session behind the refresh cookie. Always succeeds, even for stale cookies. */
@Injectable()
export class LogoutUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const record = await this.repository.findRefreshToken(sha256Hex(refreshToken));
    if (!record || record.session.revokedAt) return;

    const { session } = record;
    const ids = await this.repository.transaction(async (tx) => {
      const revoked = await this.sessions.revoke(
        { userId: session.userId, sessionIds: [session.id] },
        'logout',
        tx,
      );
      await this.audit.record(
        {
          action: 'auth.logout',
          entityType: 'session',
          entityId: session.id,
          actorId: session.userId,
          orgId: session.user.orgId,
        },
        tx,
      );
      return revoked;
    });
    await this.sessions.afterRevoke(ids);
  }
}
