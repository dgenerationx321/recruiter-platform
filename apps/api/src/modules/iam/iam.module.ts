import { Module } from '@nestjs/common';
import { AdminRolesController } from './api/admin-roles.controller';
import { PermissionGuard } from './api/permission.guard';
import { ListRolesUseCase } from './application/list-roles.usecase';
import { PermissionService } from './application/permission.service';
import { IamRepository } from './infra/iam.repository';

/** RBAC: roles, permissions, scopes and the permission guard. Depends on no other module. */
@Module({
  controllers: [AdminRolesController],
  providers: [IamRepository, PermissionService, PermissionGuard, ListRolesUseCase],
  exports: [PermissionService, PermissionGuard],
})
export class IamModule {}
