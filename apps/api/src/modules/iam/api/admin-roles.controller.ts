import { Controller, Get } from '@nestjs/common';
import { PERMISSIONS, type RoleListItem } from '@recruit/contracts';
import { ListRolesUseCase } from '../application/list-roles.usecase';
import { RequirePermission } from './require-permission.decorator';

@Controller('admin')
export class AdminRolesController {
  constructor(private readonly listRolesUseCase: ListRolesUseCase) {}

  /** Read-only for now; the role editor is FR-ADM-04 (P1). */
  @Get('roles')
  @RequirePermission('iam.role.read', { minScope: 'all' })
  listRoles(): Promise<RoleListItem[]> {
    return this.listRolesUseCase.execute();
  }

  /** The permission catalogue, for role editors and documentation. */
  @Get('permissions')
  @RequirePermission('iam.role.read', { minScope: 'all' })
  listPermissions(): { code: string; description: string }[] {
    return Object.entries(PERMISSIONS).map(([code, description]) => ({ code, description }));
  }
}
