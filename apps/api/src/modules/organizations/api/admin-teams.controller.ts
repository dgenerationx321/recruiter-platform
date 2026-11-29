import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  type CreateTeamRequest,
  CreateTeamRequestSchema,
  type TeamListItem,
  UlidSchema,
  type UpdateTeamRequest,
  UpdateTeamRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { CreateTeamUseCase } from '../application/create-team.usecase';
import { DeleteTeamUseCase } from '../application/delete-team.usecase';
import { ListTeamsUseCase } from '../application/list-teams.usecase';
import { UpdateTeamUseCase } from '../application/update-team.usecase';

/** Recruiter teams (lead + members); the basis of the "team" permission scope. */
@Controller('admin/teams')
export class AdminTeamsController {
  constructor(
    private readonly listTeams: ListTeamsUseCase,
    private readonly createTeam: CreateTeamUseCase,
    private readonly updateTeam: UpdateTeamUseCase,
    private readonly deleteTeam: DeleteTeamUseCase,
  ) {}

  @Get()
  @RequirePermission('organizations.team.read')
  list(): Promise<TeamListItem[]> {
    return this.listTeams.execute();
  }

  @Post()
  @RequirePermission('organizations.team.manage', { minScope: 'all' })
  create(
    @Body(new ZodPipe(CreateTeamRequestSchema)) body: CreateTeamRequest,
  ): Promise<TeamListItem> {
    return this.createTeam.execute(body);
  }

  @Patch(':id')
  @RequirePermission('organizations.team.manage', { minScope: 'all' })
  update(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
    @Body(new ZodPipe(UpdateTeamRequestSchema)) body: UpdateTeamRequest,
  ): Promise<TeamListItem> {
    return this.updateTeam.execute(id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('organizations.team.manage', { minScope: 'all' })
  async remove(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<void> {
    await this.deleteTeam.execute(id);
  }
}
