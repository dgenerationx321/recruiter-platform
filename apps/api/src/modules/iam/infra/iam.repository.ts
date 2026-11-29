import { Injectable } from '@nestjs/common';
import type { DbClient } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';
import type { Grant } from '../domain/permission-resolution';

export interface RoleRef {
  id: string;
  key: string;
  name: string;
  userType: string;
}

@Injectable()
export class IamRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Every (permission, scope) granted to the user through live roles. */
  async grantsForUser(userId: string, db: DbClient = this.prisma.client): Promise<Grant[]> {
    const rows = await db.rolePermission.findMany({
      where: { role: { deletedAt: null, users: { some: { userId } } } },
      select: { scope: true, permission: { select: { code: true } } },
    });
    return rows.map((row) => ({ code: row.permission.code, scope: row.scope }));
  }

  async rolesForUsers(
    userIds: string[],
    db: DbClient = this.prisma.client,
  ): Promise<Map<string, RoleRef[]>> {
    const rows = await db.userRole.findMany({
      where: { userId: { in: userIds }, role: { deletedAt: null } },
      select: {
        userId: true,
        role: { select: { id: true, key: true, name: true, userType: true } },
      },
      orderBy: { assignedAt: 'asc' },
    });
    const byUser = new Map<string, RoleRef[]>();
    for (const row of rows) {
      const list = byUser.get(row.userId) ?? [];
      list.push(row.role);
      byUser.set(row.userId, list);
    }
    return byUser;
  }

  /** System roles plus the org's custom roles with these keys. */
  async findRolesByKeys(
    keys: string[],
    orgId: string | null,
    db: DbClient = this.prisma.client,
  ): Promise<RoleRef[]> {
    return db.role.findMany({
      where: {
        key: { in: keys },
        deletedAt: null,
        OR: [{ orgId: null }, ...(orgId ? [{ orgId }] : [])],
      },
      select: { id: true, key: true, name: true, userType: true },
    });
  }

  async replaceUserRoles(
    userId: string,
    roleIds: string[],
    assignedBy: string | null,
    db: DbClient,
  ): Promise<void> {
    await db.userRole.deleteMany({ where: { userId } });
    await db.userRole.createMany({
      data: roleIds.map((roleId) => ({ userId, roleId, assignedBy })),
    });
  }

  async addUserRole(userId: string, roleId: string, db: DbClient): Promise<void> {
    await db.userRole.createMany({ data: [{ userId, roleId }], skipDuplicates: true });
  }

  async listRoles(orgId: string | null, db: DbClient = this.prisma.client) {
    return db.role.findMany({
      where: { deletedAt: null, OR: [{ orgId: null }, ...(orgId ? [{ orgId }] : [])] },
      orderBy: [{ isSystem: 'desc' }, { userType: 'asc' }, { name: 'asc' }],
      include: {
        permissions: {
          select: { scope: true, permission: { select: { code: true } } },
          orderBy: { permission: { code: 'asc' } },
        },
      },
    });
  }
}
