import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AdminRolesController } from './api/admin-roles.controller';
import { PermissionGuard } from './api/permission.guard';
import { ListRolesUseCase } from './application/list-roles.usecase';
import { ManageRolesUseCase } from './application/manage-roles.usecase';
import { PermissionService } from './application/permission.service';
import { IamRepository } from './infra/iam.repository';

/** RBAC: roles (system and custom), permissions, scopes and the permission guard. */
@Module({
  imports: [ActivityAuditModule],
  controllers: [AdminRolesController],
  providers: [
    IamRepository,
    PermissionService,
    PermissionGuard,
    ListRolesUseCase,
    ManageRolesUseCase,
  ],
  exports: [PermissionService, PermissionGuard],
})
export class IamModule {}
