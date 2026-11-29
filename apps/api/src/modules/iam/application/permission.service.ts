import { Inject, Injectable, Logger } from '@nestjs/common';
import { HttpStatus } from '@nestjs/common';
import type { PermissionMap, UserType } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { AppError } from '@recruit/server-core';
import type Redis from 'ioredis';
import { REDIS } from '../../../infra/tokens';
import { resolvePermissions } from '../domain/permission-resolution';
import { IamRepository, type RoleRef } from '../infra/iam.repository';

const CACHE_TTL_SECONDS = 10 * 60;

/**
 * RBAC resolution (docs/lld-api.md §11.4): user → roles → permissions with scope, cached in
 * Redis per user and invalidated whenever the user's roles change.
 */
@Injectable()
export class PermissionService {
  private readonly logger = new Logger(PermissionService.name);

  constructor(
    private readonly repository: IamRepository,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async permissionsFor(userId: string): Promise<PermissionMap> {
    const key = this.cacheKey(userId);
    const cached = await this.redis.get(key).catch((error: Error) => {
      this.logger.warn(`Permission cache read failed: ${error.message}`);
      return null;
    });
    if (cached) return JSON.parse(cached) as PermissionMap;

    const permissions = resolvePermissions(await this.repository.grantsForUser(userId));
    await this.redis
      .set(key, JSON.stringify(permissions), 'EX', CACHE_TTL_SECONDS)
      .catch(() => undefined);
    return permissions;
  }

  async invalidate(userId: string): Promise<void> {
    await this.redis.del(this.cacheKey(userId)).catch(() => undefined);
  }

  async rolesFor(userIds: string[], db?: DbClient): Promise<Map<string, RoleRef[]>> {
    return this.repository.rolesForUsers(userIds, db);
  }

  /**
   * Replaces a user's roles. Roles must exist (system or the user's org) and be meant for the
   * user's type: a client user can never receive an internal role.
   */
  async setUserRoles(
    user: { id: string; userType: UserType; orgId: string | null },
    roleKeys: string[],
    assignedBy: string | null,
    db: DbClient,
  ): Promise<RoleRef[]> {
    const unique = [...new Set(roleKeys)];
    const roles = await this.repository.findRolesByKeys(unique, user.orgId, db);
    const found = new Set(roles.map((role) => role.key));
    const missing = unique.filter((key) => !found.has(key));
    const wrongType = roles.filter((role) => role.userType !== user.userType).map((r) => r.key);
    if (missing.length > 0 || wrongType.length > 0) {
      throw new AppError('ROLE_NOT_ASSIGNABLE', 'One or more roles cannot be given to this user', {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        details: { unknown: missing, wrongUserType: wrongType },
      });
    }
    await this.repository.replaceUserRoles(
      user.id,
      roles.map((role) => role.id),
      assignedBy,
      db,
    );
    await this.invalidate(user.id);
    return roles;
  }

  /** Adds one system role (e.g. "candidate" on sign-up) without touching the others. */
  async grantSystemRole(userId: string, key: string, db: DbClient): Promise<void> {
    const [role] = await this.repository.findRolesByKeys([key], null, db);
    if (!role) throw new Error(`System role "${key}" is missing; run pnpm db:seed`);
    await this.repository.addUserRole(userId, role.id, db);
    await this.invalidate(userId);
  }

  private cacheKey(userId: string): string {
    return `perm:v1:${userId}`;
  }
}
