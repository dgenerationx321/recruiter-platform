import { HttpStatus, Injectable } from '@nestjs/common';
import { type InviteUserRequest, newId, type UserListItem } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { PermissionService } from '../../iam';
import { LINK_POLICY } from '../domain/auth-policy';
import { AuthRepository } from '../infra/auth.repository';
import { LinkChallengeService } from './link-challenge.service';
import { toUserListItem } from './user-list-item';

/** FR-ADM-03: invite an internal user with roles; they set a password from the emailed link. */
@Injectable()
export class InviteUserUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly permissions: PermissionService,
    private readonly links: LinkChallengeService,
    private readonly audit: AuditService,
  ) {}

  async execute(input: InviteUserRequest): Promise<UserListItem> {
    const actor = RequestContext.requireActor();
    const existing = await this.repository.findUserByEmail('internal', input.email);
    if (existing) {
      throw new AppError('USER_ALREADY_EXISTS', 'A user with this email already exists', {
        status: HttpStatus.CONFLICT,
        details: { userId: existing.id },
      });
    }

    return this.repository.transaction(async (tx) => {
      const orgId = await this.repository.platformOrgId(tx);
      const user = await tx.user.create({
        data: {
          id: newId(),
          orgId,
          userType: 'internal',
          email: input.email,
          fullName: input.fullName,
          status: 'invited',
          createdBy: actor.userId,
          updatedBy: actor.userId,
        },
      });
      const roles = await this.permissions.setUserRoles(
        { id: user.id, userType: 'internal', orgId },
        input.roleKeys,
        actor.userId,
        tx,
      );
      await this.links.create(user, 'invite', LINK_POLICY.inviteSeconds, tx);
      await this.audit.record(
        {
          action: 'iam.user.invited',
          entityType: 'user',
          entityId: user.id,
          orgId,
          after: { email: user.email, roles: roles.map((r) => r.key) },
        },
        tx,
      );
      return toUserListItem(user, roles);
    });
  }
}
