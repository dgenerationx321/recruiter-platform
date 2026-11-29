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
  type CreateOrgRequest,
  CreateOrgRequestSchema,
  type InviteClientUserRequest,
  InviteClientUserRequestSchema,
  type ListOrgsQuery,
  ListOrgsQuerySchema,
  type ListUsersQuery,
  ListUsersQuerySchema,
  type OrgDetail,
  type OrgListItem,
  type Page,
  UlidSchema,
  type UpdateOrgRequest,
  UpdateOrgRequestSchema,
  type UpdateUserRequest,
  UpdateUserRequestSchema,
  type UserListItem,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import {
  InviteUserUseCase,
  ListUsersUseCase,
  ResendInviteUseCase,
  ResetUserMfaUseCase,
  UpdateUserUseCase,
} from '../../auth';
import { RequirePermission } from '../../iam';
import { CreateOrgUseCase } from '../application/create-org.usecase';
import { GetOrgUseCase } from '../application/get-org.usecase';
import { ListOrgsUseCase } from '../application/list-orgs.usecase';
import { OrgAudienceUseCase } from '../application/org-audience.usecase';
import { UpdateOrgUseCase } from '../application/update-org.usecase';

const id = new ZodPipe(UlidSchema);

/**
 * FR-ADM-01 client organizations and FR-CLI-01 client onboarding. Reading follows the caller's
 * scope (account managers: their own clients); changes need platform-wide manage permission.
 */
@Controller('admin/orgs')
export class AdminOrgsController {
  constructor(
    private readonly listOrgs: ListOrgsUseCase,
    private readonly getOrg: GetOrgUseCase,
    private readonly createOrg: CreateOrgUseCase,
    private readonly updateOrg: UpdateOrgUseCase,
    private readonly orgAudience: OrgAudienceUseCase,
    private readonly listUsers: ListUsersUseCase,
    private readonly inviteUser: InviteUserUseCase,
    private readonly updateUser: UpdateUserUseCase,
    private readonly resendInvite: ResendInviteUseCase,
    private readonly resetUserMfa: ResetUserMfaUseCase,
  ) {}

  @Get()
  @RequirePermission('organizations.org.read')
  list(@Query(new ZodPipe(ListOrgsQuerySchema)) query: ListOrgsQuery): Promise<Page<OrgListItem>> {
    return this.listOrgs.execute(query);
  }

  @Post()
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  create(@Body(new ZodPipe(CreateOrgRequestSchema)) body: CreateOrgRequest): Promise<OrgDetail> {
    return this.createOrg.execute(body);
  }

  @Get(':id')
  @RequirePermission('organizations.org.read')
  get(@Param('id', id) orgId: string): Promise<OrgDetail> {
    return this.getOrg.execute(orgId);
  }

  @Patch(':id')
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  update(
    @Param('id', id) orgId: string,
    @Body(new ZodPipe(UpdateOrgRequestSchema)) body: UpdateOrgRequest,
  ): Promise<OrgDetail> {
    return this.updateOrg.execute(orgId, body);
  }

  // ── Client users of one organization ──

  @Get(':id/users')
  @RequirePermission('organizations.org.read')
  async users(
    @Param('id', id) orgId: string,
    @Query(new ZodPipe(ListUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<Page<UserListItem>> {
    return this.listUsers.execute(query, await this.orgAudience.execute(orgId));
  }

  @Post(':id/users')
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  async invite(
    @Param('id', id) orgId: string,
    @Body(new ZodPipe(InviteClientUserRequestSchema)) body: InviteClientUserRequest,
  ): Promise<UserListItem> {
    return this.inviteUser.execute(
      body,
      await this.orgAudience.execute(orgId, { forInvite: true }),
    );
  }

  @Patch(':id/users/:userId')
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  async updateClientUser(
    @Param('id', id) orgId: string,
    @Param('userId', id) userId: string,
    @Body(new ZodPipe(UpdateUserRequestSchema)) body: UpdateUserRequest,
  ): Promise<UserListItem> {
    return this.updateUser.execute(userId, body, await this.orgAudience.execute(orgId));
  }

  @Post(':id/users/:userId/resend-invite')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  async resend(@Param('id', id) orgId: string, @Param('userId', id) userId: string): Promise<void> {
    await this.resendInvite.execute(
      userId,
      await this.orgAudience.execute(orgId, { forInvite: true }),
    );
  }

  @Post(':id/users/:userId/reset-mfa')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('organizations.org.manage', { minScope: 'all' })
  async resetMfa(
    @Param('id', id) orgId: string,
    @Param('userId', id) userId: string,
  ): Promise<void> {
    await this.resetUserMfa.execute(userId, await this.orgAudience.execute(orgId));
  }
}
