import { SYSTEM_ROLES, type UserType } from '@recruit/contracts';
import type { RoleOption } from './invite-user-dialog';

/** Assignable system roles for a kind of user, in the order of PRD §3.3. */
export function roleOptionsFor(userType: Exclude<UserType, 'candidate'>): RoleOption[] {
  return SYSTEM_ROLES.filter((role) => role.userType === userType).map((role) => ({
    key: role.key,
    name: role.name,
    description: role.description,
  }));
}
