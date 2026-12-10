import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode, newId, type RoleListItem, type RoleRequest } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { PrismaService } from '../../../infra/prisma.service';
import { AuditService } from '../../activity-audit';
import { ListRolesUseCase } from './list-roles.usecase';
import { PermissionService } from './permission.service';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Role not found', { status: HttpStatus.NOT_FOUND });

/** "Senior recruiter" → "custom_senior_recruiter" (unique within the org). */
function roleKey(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);
  return `custom_${slug || 'role'}`;
}

/**
 * FR-ADM-04: custom roles beside the system ones. System roles stay as seeded (the seed keeps
 * them in step with the code); custom roles are created, edited and removed here, and everyone
 * holding a changed role gets their permissions re-read.
 */
@Injectable()
export class ManageRolesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly list: ListRolesUseCase,
    private readonly audit: AuditService,
  ) {}

  async create(input: RoleRequest): Promise<RoleListItem> {
    const orgId = RequestContext.requireActor().orgId;
    if (!orgId) throw notFound();
    const id = newId();
    let key = roleKey(input.name);
    if (await this.prisma.client.role.findFirst({ where: { orgId, key } })) {
      key = `${key}_${id.slice(-4).toLowerCase()}`;
    }
    await this.prisma.client.$transaction(async (tx) => {
      await tx.role.create({
        data: {
          id,
          orgId,
          key,
          name: input.name,
          description: input.description,
          userType: input.userType,
          isSystem: false,
        },
      });
      await this.writeGrants(id, input, tx);
      await this.audit.record(
        {
          action: 'iam.role.created',
          entityType: 'role',
          entityId: id,
          orgId,
          after: { name: input.name, userType: input.userType, grants: input.grants },
        },
        tx,
      );
    });
    return this.one(id);
  }

  async update(id: string, input: RoleRequest): Promise<RoleListItem> {
    const role = await this.custom(id);
    if (role.userType !== input.userType) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'A role keeps its kind of user', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'userType', message: 'A role keeps its kind of user' }] },
      });
    }
    const before = await this.one(id);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.role.update({
        where: { id },
        data: { name: input.name, description: input.description, version: { increment: 1 } },
      });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      await this.writeGrants(id, input, tx);
      await this.audit.record(
        {
          action: 'iam.role.updated',
          entityType: 'role',
          entityId: id,
          orgId: role.orgId,
          before: { name: before.name, grants: before.permissions },
          after: { name: input.name, grants: input.grants },
        },
        tx,
      );
    });
    await this.refreshHolders(id);
    return this.one(id);
  }

  async remove(id: string): Promise<void> {
    const role = await this.custom(id);
    const holders = await this.prisma.client.userRole.count({ where: { roleId: id } });
    if (holders > 0) {
      throw new AppError(
        'ROLE_IN_USE',
        `${holders} people still have this role. Move them first.`,
        {
          status: HttpStatus.CONFLICT,
        },
      );
    }
    await this.prisma.client.role.update({ where: { id }, data: { deletedAt: new Date() } });
    await this.audit.record({
      action: 'iam.role.deleted',
      entityType: 'role',
      entityId: id,
      orgId: role.orgId,
    });
  }

  private async writeGrants(
    roleId: string,
    input: RoleRequest,
    tx: Parameters<Parameters<PrismaService['client']['$transaction']>[0]>[0],
  ): Promise<void> {
    const perms = await tx.permission.findMany({
      where: { code: { in: input.grants.map((g) => g.code) } },
      select: { id: true, code: true },
    });
    const ids = new Map(perms.map((p) => [p.code, p.id]));
    await tx.rolePermission.createMany({
      data: input.grants.flatMap((g) => {
        const permissionId = ids.get(g.code);
        return permissionId ? [{ roleId, permissionId, scope: g.scope }] : [];
      }),
    });
  }

  private async custom(id: string) {
    const orgId = RequestContext.requireActor().orgId;
    const role = await this.prisma.client.role.findFirst({
      where: { id, orgId, deletedAt: null },
    });
    if (!role) throw notFound();
    if (role.isSystem) {
      throw new AppError('ROLE_SYSTEM', 'System roles cannot be changed here', {
        status: HttpStatus.CONFLICT,
      });
    }
    return role;
  }

  /** People holding the role read their permissions afresh on their next request. */
  private async refreshHolders(roleId: string): Promise<void> {
    const holders = await this.prisma.client.userRole.findMany({
      where: { roleId },
      select: { userId: true },
    });
    for (const h of holders) await this.permissions.invalidate(h.userId);
  }

  private async one(id: string): Promise<RoleListItem> {
    const role = (await this.list.execute()).find((r) => r.id === id);
    if (!role) throw notFound();
    return role;
  }
}
