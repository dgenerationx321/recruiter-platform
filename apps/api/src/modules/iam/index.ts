export { IamModule } from './iam.module';
export { PermissionService } from './application/permission.service';
export { PermissionGuard, currentScope } from './api/permission.guard';
export { RequirePermission } from './api/require-permission.decorator';
export type { RoleRef } from './infra/iam.repository';
