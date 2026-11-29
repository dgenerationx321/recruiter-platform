import { Injectable } from '@nestjs/common';
import type { AcceptInviteRequest } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { PasswordHasher } from '../infra/password-hasher';
import { LinkChallengeService } from './link-challenge.service';
import { PasswordStepService } from './password-step.service';
import type { AuthOutcome } from './session.service';

/**
 * FR-ADM-03: an invited user opens the emailed link, chooses a password and continues straight
 * into 2FA enrolment. Opening the link proves the email address.
 */
@Injectable()
export class AcceptInviteUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly links: LinkChallengeService,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly passwordStep: PasswordStepService,
  ) {}

  async execute(input: AcceptInviteRequest): Promise<AuthOutcome> {
    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.repository.transaction(async (tx) => {
      const invited = await this.links.consume(input.token, 'invite', tx);
      if (invited.status !== 'invited') throw AuthErrors.invalidToken();
      const activated = await tx.user.update({
        where: { id: invited.id },
        data: {
          passwordHash,
          status: 'active',
          emailVerifiedAt: invited.emailVerifiedAt ?? new Date(),
          ...(input.fullName ? { fullName: input.fullName } : {}),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          action: 'iam.user.invite_accepted',
          entityType: 'user',
          entityId: invited.id,
          actorId: invited.id,
          orgId: invited.orgId,
        },
        tx,
      );
      return activated;
    });
    return this.passwordStep.next(user, 'invite');
  }
}
