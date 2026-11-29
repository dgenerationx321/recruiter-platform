import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';

/** Signs out one of the user's own devices. */
@Injectable()
export class RevokeSessionUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(sessionId: string): Promise<void> {
    const actor = RequestContext.requireActor();
    const ids = await this.repository.transaction(async (tx) => {
      const revoked = await this.sessions.revoke(
        { userId: actor.userId, sessionIds: [sessionId] },
        'logout',
        tx,
      );
      if (revoked.length === 0) {
        throw new AppError(CommonErrorCode.NOT_FOUND, 'Session not found', {
          status: HttpStatus.NOT_FOUND,
        });
      }
      await this.audit.record(
        { action: 'auth.session.revoked', entityType: 'session', entityId: sessionId },
        tx,
      );
      return revoked;
    });
    await this.sessions.afterRevoke(ids);
  }
}
