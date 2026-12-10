import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  PERMISSIONS,
  type RoleListItem,
  type RoleRequest,
  RoleRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { ListRolesUseCase } from '../application/list-roles.usecase';
import { ManageRolesUseCase } from '../application/manage-roles.usecase';
import { RequirePermission } from './require-permission.decorator';

@Controller('admin')
export class AdminRolesController {
  constructor(
    private readonly listRolesUseCase: ListRolesUseCase,
    private readonly manage: ManageRolesUseCase,
  ) {}

  /** System roles and custom ones (FR-ADM-04). */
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

  @Post('roles')
  @RequirePermission('iam.role.manage', { minScope: 'all' })
  create(@Body(new ZodPipe(RoleRequestSchema)) body: RoleRequest): Promise<RoleListItem> {
    return this.manage.create(body);
  }

  @Put('roles/:id')
  @RequirePermission('iam.role.manage', { minScope: 'all' })
  update(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
    @Body(new ZodPipe(RoleRequestSchema)) body: RoleRequest,
  ): Promise<RoleListItem> {
    return this.manage.update(id, body);
  }

  @Delete('roles/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('iam.role.manage', { minScope: 'all' })
  remove(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    return this.manage.remove(id);
  }
}
