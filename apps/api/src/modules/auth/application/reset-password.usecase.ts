import { Injectable } from '@nestjs/common';
import type { ResetPasswordRequest } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { PasswordHasher } from '../infra/password-hasher';
import { LinkChallengeService } from './link-challenge.service';
import { SessionService } from './session.service';

/** Sets a new password from an emailed link and signs the user out everywhere. */
@Injectable()
export class ResetPasswordUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly links: LinkChallengeService,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(input: ResetPasswordRequest): Promise<void> {
    const passwordHash = await this.hasher.hash(input.password);
    const revoked = await this.repository.transaction(async (tx) => {
      const user = await this.links.consume(input.token, 'password_reset', tx);
      if (user.status !== 'active') throw AuthErrors.invalidToken();
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash, version: { increment: 1 } },
      });
      const ids = await this.sessions.revoke({ userId: user.id }, 'password_reset', tx);
      await this.audit.record(
        {
          action: 'auth.password.reset',
          entityType: 'user',
          entityId: user.id,
          actorId: user.id,
          orgId: user.orgId,
          after: { sessionsRevoked: ids.length },
        },
        tx,
      );
      return ids;
    });
    await this.sessions.afterRevoke(revoked);
  }
}
