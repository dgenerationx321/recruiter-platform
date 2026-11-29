import { Injectable } from '@nestjs/common';
import type { TeamListItem } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { currentScope } from '../../iam';
import { TeamsRepository } from '../infra/teams.repository';
import { PeopleService } from './people.service';
import { toTeamItems } from './team-mapper';

/** Recruiter teams of our organization. Team leads (scope "team") see the teams they lead. */
@Injectable()
export class ListTeamsUseCase {
  constructor(
    private readonly repository: TeamsRepository,
    private readonly people: PeopleService,
  ) {}

  async execute(): Promise<TeamListItem[]> {
    const actor = RequestContext.requireActor();
    const ledBy = currentScope('organizations.team.read') === 'all' ? undefined : actor.userId;
    return toTeamItems(await this.repository.list(actor.orgId as string, ledBy), this.people);
  }
}
