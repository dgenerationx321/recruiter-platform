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
  CommonErrorCode,
  type InviteClientUserRequest,
  InviteClientUserRequestSchema,
  type ListUsersQuery,
  ListUsersQuerySchema,
  type Page,
  UlidSchema,
  type UpdateUserRequest,
  UpdateUserRequestSchema,
  type UserListItem,
} from '@recruit/contracts';
import { AppError, RequestContext, ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { InviteUserUseCase } from '../application/invite-user.usecase';
import { ListUsersUseCase } from '../application/list-users.usecase';
import { ResendInviteUseCase } from '../application/resend-invite.usecase';
import { ResetUserMfaUseCase } from '../application/reset-user-mfa.usecase';
import { UpdateUserUseCase } from '../application/update-user.usecase';
import type { UserAudience } from '../domain/user-audience';

/** The signed-in client user's own organization; the org always comes from the token. */
function ownOrg(): UserAudience {
  const actor = RequestContext.requireActor();
  if (actor.userType !== 'client' || !actor.orgId) {
    throw new AppError(CommonErrorCode.FORBIDDEN, 'Only client users can manage a client team', {
      status: HttpStatus.FORBIDDEN,
    });
  }
  return { userType: 'client', orgId: actor.orgId };
}

/** FR-CLI-02: client admins manage their own users (client admin, hiring manager, interviewer). */
@Controller('client/users')
export class ClientUsersController {
  constructor(
    private readonly listUsers: ListUsersUseCase,
    private readonly inviteUser: InviteUserUseCase,
    private readonly updateUser: UpdateUserUseCase,
    private readonly resendInvite: ResendInviteUseCase,
    private readonly resetUserMfa: ResetUserMfaUseCase,
  ) {}

  @Get()
  @RequirePermission('iam.user.read', { minScope: 'org' })
  list(
    @Query(new ZodPipe(ListUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<Page<UserListItem>> {
    return this.listUsers.execute(query, ownOrg());
  }

  @Post()
  @RequirePermission('iam.user.manage', { minScope: 'org' })
  invite(
    @Body(new ZodPipe(InviteClientUserRequestSchema)) body: InviteClientUserRequest,
  ): Promise<UserListItem> {
    return this.inviteUser.execute(body, ownOrg());
  }

  @Patch(':id')
  @RequirePermission('iam.user.manage', { minScope: 'org' })
  update(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
    @Body(new ZodPipe(UpdateUserRequestSchema)) body: UpdateUserRequest,
  ): Promise<UserListItem> {
    return this.updateUser.execute(id, body, ownOrg());
  }

  @Post(':id/resend-invite')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('iam.user.manage', { minScope: 'org' })
  async resend(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.resendInvite.execute(id, ownOrg());
  }

  @Post(':id/reset-mfa')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('iam.user.manage', { minScope: 'org' })
  async resetMfa(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.resetUserMfa.execute(id, ownOrg());
  }
}
