import {
  type PermissionCode,
  type PermissionMap,
  PERMISSIONS,
  type Scope,
  SCOPES,
  scopeRank,
  widestScope,
} from '@recruit/contracts';

export interface Grant {
  code: string;
  scope: string;
}

/**
 * Collapses the grants of all a user's roles into code → widest scope. Unknown codes or scopes
 * (e.g. a permission removed from the catalogue but still in the table) are ignored rather than
 * trusted.
 */
export function resolvePermissions(grants: Grant[]): PermissionMap {
  const result: PermissionMap = {};
  for (const grant of grants) {
    if (!(grant.code in PERMISSIONS)) continue;
    if (!(SCOPES as readonly string[]).includes(grant.scope)) continue;
    const code = grant.code as PermissionCode;
    const scope = grant.scope as Scope;
    const current = result[code];
    result[code] = current ? widestScope(current, scope) : scope;
  }
  return result;
}

/** True when `permissions` grants `code` with at least `minScope`. */
export function allows(
  permissions: PermissionMap,
  code: PermissionCode,
  minScope?: Scope,
): boolean {
  const held = permissions[code];
  if (!held) return false;
  return minScope ? scopeRank(held) >= scopeRank(minScope) : true;
}
