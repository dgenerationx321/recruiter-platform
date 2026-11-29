import { HttpStatus } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError } from '@recruit/server-core';

/**
 * Which users an admin screen may see and change:
 * - platform admins manage internal users ({ userType: 'internal' });
 * - platform admins manage one client's users ({ userType: 'client', orgId });
 * - a client admin manages their own org ({ userType: 'client', orgId: actor.orgId }).
 */
export type UserAudience = { userType: 'internal' } | { userType: 'client'; orgId: string };

export const INTERNAL_AUDIENCE: UserAudience = { userType: 'internal' };

export function inAudience(
  user: { userType: string; orgId: string | null },
  audience: UserAudience,
): boolean {
  if (user.userType !== audience.userType) return false;
  return audience.userType === 'internal' || user.orgId === audience.orgId;
}

/** Same answer for "does not exist" and "not yours", so other orgs' users stay invisible. */
export function userNotFound(): AppError {
  return new AppError(CommonErrorCode.NOT_FOUND, 'User not found', {
    status: HttpStatus.NOT_FOUND,
  });
}
