import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type InviteUserRequest,
  InviteUserRequestSchema,
  type ListUsersQuery,
  ListUsersQuerySchema,
  type Page,
  UlidSchema,
  type UpdateUserRequest,
  UpdateUserRequestSchema,
  type UserListItem,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { InviteUserUseCase } from '../application/invite-user.usecase';
import { ListUsersUseCase } from '../application/list-users.usecase';
import { ResendInviteUseCase } from '../application/resend-invite.usecase';
import { ResetUserMfaUseCase } from '../application/reset-user-mfa.usecase';
import { UpdateUserUseCase } from '../application/update-user.usecase';
import { INTERNAL_AUDIENCE } from '../domain/user-audience';

/**
 * FR-ADM-03: internal user management. Platform-wide scope is required, so a client admin
 * (whose iam.user.* scope is their own org) cannot reach these routes.
 */
@Controller('admin/users')
export class AdminUsersController {
  constructor(
    private readonly listUsers: ListUsersUseCase,
    private readonly inviteUser: InviteUserUseCase,
    private readonly updateUser: UpdateUserUseCase,
    private readonly resendInvite: ResendInviteUseCase,
    private readonly resetUserMfa: ResetUserMfaUseCase,
  ) {}

  @Get()
  @RequirePermission('iam.user.read', { minScope: 'all' })
  list(
    @Query(new ZodPipe(ListUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<Page<UserListItem>> {
    return this.listUsers.execute(query, INTERNAL_AUDIENCE);
  }

  @Post()
  @RequirePermission('iam.user.manage', { minScope: 'all' })
  invite(
    @Body(new ZodPipe(InviteUserRequestSchema)) body: InviteUserRequest,
  ): Promise<UserListItem> {
    return this.inviteUser.execute(body, INTERNAL_AUDIENCE);
  }

  @Patch(':id')
  @RequirePermission('iam.user.manage', { minScope: 'all' })
  update(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
    @Body(new ZodPipe(UpdateUserRequestSchema)) body: UpdateUserRequest,
  ): Promise<UserListItem> {
    return this.updateUser.execute(id, body, INTERNAL_AUDIENCE);
  }

  @Post(':id/resend-invite')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('iam.user.manage', { minScope: 'all' })
  async resend(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.resendInvite.execute(id, INTERNAL_AUDIENCE);
  }

  @Post(':id/reset-mfa')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('iam.user.manage', { minScope: 'all' })
  async resetMfa(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.resetUserMfa.execute(id, INTERNAL_AUDIENCE);
  }
}
