import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { LINK_POLICY } from '../domain/auth-policy';
import { AuthRepository } from '../infra/auth.repository';
import { LinkChallengeService } from './link-challenge.service';

/** Sends a fresh invite link to a user who has not accepted yet; older links stop working. */
@Injectable()
export class ResendInviteUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly links: LinkChallengeService,
    private readonly audit: AuditService,
  ) {}

  async execute(userId: string): Promise<void> {
    const user = await this.repository.findUserById(userId);
    if (!user || user.userType !== 'internal') {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'User not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    if (user.status !== 'invited') {
      throw new AppError('USER_NOT_INVITED', 'This user has already accepted the invite', {
        status: HttpStatus.CONFLICT,
      });
    }
    await this.repository.transaction(async (tx) => {
      await this.links.create(user, 'invite', LINK_POLICY.inviteSeconds, tx);
      await this.audit.record(
        {
          action: 'iam.user.invite_resent',
          entityType: 'user',
          entityId: user.id,
          orgId: user.orgId,
        },
        tx,
      );
    });
  }
}
