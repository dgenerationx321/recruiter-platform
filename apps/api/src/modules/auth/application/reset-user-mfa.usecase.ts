import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';

/**
 * FR-ADM-03 "reset 2FA": for a user who lost their authenticator. Clears the secret and ends
 * all sessions; the next sign-in walks them through enrolment again.
 */
@Injectable()
export class ResetUserMfaUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(userId: string): Promise<void> {
    const user = await this.repository.findUserById(userId);
    if (!user || user.userType !== 'internal') {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'User not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    const revoked = await this.repository.transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          mfaSecretEnc: null,
          mfaPendingEnc: null,
          mfaEnabledAt: null,
          mfaLastStep: null,
          version: { increment: 1 },
        },
      });
      const ids = await this.sessions.revoke({ userId }, 'mfa_reset', tx);
      await this.audit.record(
        { action: 'auth.mfa.reset', entityType: 'user', entityId: userId, orgId: user.orgId },
        tx,
      );
      return ids;
    });
    await this.sessions.afterRevoke(revoked);
  }
}
