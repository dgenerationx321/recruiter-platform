import { Global, Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule, ORG_ACCESS_POLICY } from '../auth';
import { IamModule } from '../iam';
import { AdminOrgsController } from './api/admin-orgs.controller';
import { AdminTeamsController } from './api/admin-teams.controller';
import { ClientDirectory } from './application/client-directory.service';
import { CreateOrgUseCase } from './application/create-org.usecase';
import { CreateTeamUseCase } from './application/create-team.usecase';
import { DeleteTeamUseCase } from './application/delete-team.usecase';
import { GetOrgUseCase } from './application/get-org.usecase';
import { ListOrgsUseCase } from './application/list-orgs.usecase';
import { ListTeamsUseCase } from './application/list-teams.usecase';
import { OrgAccessService } from './application/org-access.service';
import { OrgAudienceUseCase } from './application/org-audience.usecase';
import { PeopleService } from './application/people.service';
import { TeamDirectory } from './application/team-directory.service';
import { UpdateOrgUseCase } from './application/update-org.usecase';
import { UpdateTeamUseCase } from './application/update-team.usecase';
import { OrganizationsRepository } from './infra/organizations.repository';
import { TeamsRepository } from './infra/teams.repository';

/**
 * Client organizations (FR-ADM-01), client onboarding (FR-CLI-01) and recruiter teams.
 * Global only to provide auth's ORG_ACCESS_POLICY port without auth importing this module.
 */
@Global()
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule],
  controllers: [AdminOrgsController, AdminTeamsController],
  providers: [
    OrganizationsRepository,
    TeamsRepository,
    PeopleService,
    ClientDirectory,
    TeamDirectory,
    OrgAccessService,
    { provide: ORG_ACCESS_POLICY, useExisting: OrgAccessService },
    ListOrgsUseCase,
    GetOrgUseCase,
    CreateOrgUseCase,
    UpdateOrgUseCase,
    OrgAudienceUseCase,
    ListTeamsUseCase,
    CreateTeamUseCase,
    UpdateTeamUseCase,
    DeleteTeamUseCase,
  ],
  exports: [ORG_ACCESS_POLICY, ClientDirectory, TeamDirectory, CreateOrgUseCase],
})
export class OrganizationsModule {}
