import { SetMetadata } from '@nestjs/common';
import type { PermissionCode, Scope } from '@recruit/contracts';

export const PERMISSION_KEY = 'recruit:permission';

export interface PermissionRequirement {
  code: PermissionCode;
  /** Reject holders whose scope is narrower, e.g. 'all' for platform-wide admin screens. */
  minScope?: Scope;
}

/**
 * Route-level RBAC check (CLAUDE.md: permissions are enforced in the API layer). The granted
 * scope is available to use cases via `currentScope(code)`; repositories apply it as a filter.
 */
export const RequirePermission = (code: PermissionCode, options: { minScope?: Scope } = {}) =>
  SetMetadata<string, PermissionRequirement>(PERMISSION_KEY, { code, ...options });
