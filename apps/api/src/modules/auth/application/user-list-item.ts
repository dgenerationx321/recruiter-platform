import type { UserListItem, UserStatus } from '@recruit/contracts';
import type { RoleRef } from '../../iam';
import type { UserRecord } from '../infra/auth.repository';

export function toUserListItem(user: UserRecord, roles: RoleRef[]): UserListItem {
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    status: user.status as UserStatus,
    roles: roles.map((role) => ({ key: role.key, name: role.name })),
    mfaEnabled: user.mfaEnabledAt !== null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    version: user.version,
  };
}
