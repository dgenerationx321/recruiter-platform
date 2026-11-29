import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode, type UpdateUserRequest, type UserListItem } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { PermissionService } from '../../iam';
import { inAudience, type UserAudience, userNotFound } from '../domain/user-audience';
import { AuthRepository } from '../infra/auth.repository';
import { SessionService } from './session.service';
import { toUserListItem } from './user-list-item';

/**
 * FR-ADM-03: rename, change roles, deactivate or reactivate an internal user. Uses the
 * `version` the admin last saw (409 if someone changed the user meanwhile). Deactivation ends
 * every session at once.
 */
@Injectable()
export class UpdateUserUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly permissions: PermissionService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
  ) {}

  async execute(
    userId: string,
    input: UpdateUserRequest,
    audience: UserAudience,
  ): Promise<UserListItem> {
    const actor = RequestContext.requireActor();
    if (userId === actor.userId && (input.status !== undefined || input.roleKeys !== undefined)) {
      throw new AppError('CANNOT_MODIFY_SELF', 'You cannot change your own status or roles', {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }

    const before = await this.repository.findUserById(userId);
    if (!before || !inAudience(before, audience)) throw userNotFound();
    if (input.status === 'active' && before.status === 'invited') {
      throw new AppError('USER_NOT_ACTIVATED', 'The user must accept the invite first', {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }
    const beforeRoles = (await this.permissions.rolesFor([userId])).get(userId) ?? [];

    const { user, roles, revoked } = await this.repository.transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, version: input.version, deletedAt: null },
        data: {
          ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          updatedBy: actor.userId,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new AppError(
          CommonErrorCode.CONFLICT,
          'This user was changed by someone else. Reload and try again.',
          {
            status: HttpStatus.CONFLICT,
          },
        );
      }

      const nextRoles = input.roleKeys
        ? await this.permissions.setUserRoles(
            { id: userId, userType: audience.userType, orgId: before.orgId },
            input.roleKeys,
            actor.userId,
            tx,
          )
        : beforeRoles;
      const ids =
        input.status === 'disabled' && before.status !== 'disabled'
          ? await this.sessions.revoke({ userId }, 'user_disabled', tx)
          : [];
      const after = await tx.user.findUniqueOrThrow({ where: { id: userId } });

      await this.audit.record(
        {
          action: 'iam.user.updated',
          entityType: 'user',
          entityId: userId,
          orgId: before.orgId,
          before: {
            fullName: before.fullName,
            status: before.status,
            roles: beforeRoles.map((r) => r.key),
          },
          after: {
            fullName: after.fullName,
            status: after.status,
            roles: nextRoles.map((r) => r.key),
          },
        },
        tx,
      );
      return { user: after, roles: nextRoles, revoked: ids };
    });

    await this.sessions.afterRevoke(revoked);
    if (input.roleKeys) await this.permissions.invalidate(userId);
    return toUserListItem(user, roles);
  }
}
