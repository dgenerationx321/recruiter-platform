import { Injectable } from '@nestjs/common';
import { type CreateTeamRequest, newId, type TeamListItem } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { OrgErrors } from '../domain/org-errors';
import { TeamsRepository } from '../infra/teams.repository';
import { PeopleService } from './people.service';
import { toTeamItems } from './team-mapper';

/** Create a recruiter team with a lead and members. */
@Injectable()
export class CreateTeamUseCase {
  constructor(
    private readonly repository: TeamsRepository,
    private readonly people: PeopleService,
    private readonly audit: AuditService,
  ) {}

  async execute(input: CreateTeamRequest): Promise<TeamListItem> {
    const actor = RequestContext.requireActor();
    const orgId = actor.orgId as string;
    await this.people.assertInternalWithRole(
      input.leadUserId,
      'team_lead',
      'leadUserId',
      'team lead',
    );
    await this.people.assertInternalUsers(input.memberIds, 'memberIds');
    if (await this.repository.findByName(orgId, input.name)) throw OrgErrors.teamNameTaken();

    const team = await this.repository.transaction(async (tx) => {
      const id = newId();
      await tx.team.create({
        data: {
          id,
          orgId,
          name: input.name,
          description: input.description ?? null,
          leadUserId: input.leadUserId,
          createdBy: actor.userId,
          updatedBy: actor.userId,
        },
      });
      await this.repository.replaceMembers(id, input.memberIds, actor.userId, tx);
      await this.audit.record(
        {
          action: 'organizations.team.created',
          entityType: 'team',
          entityId: id,
          after: { name: input.name, leadUserId: input.leadUserId, memberIds: input.memberIds },
        },
        tx,
      );
      return this.repository.find(id, orgId, tx);
    });
    if (!team) throw OrgErrors.notFound('Team');
    const [item] = await toTeamItems([team], this.people);
    return item as TeamListItem;
  }
}
