import { Injectable } from '@nestjs/common';
import type { RoleListItem } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { IamRepository } from '../infra/iam.repository';

/** System roles and the caller's org roles, with their grants. */
@Injectable()
export class ListRolesUseCase {
  constructor(private readonly repository: IamRepository) {}

  async execute(): Promise<RoleListItem[]> {
    const roles = await this.repository.listRoles(RequestContext.requireActor().orgId);
    return roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      userType: role.userType,
      isSystem: role.isSystem,
      permissions: role.permissions.map((p) => ({ code: p.permission.code, scope: p.scope })),
    }));
  }
}
