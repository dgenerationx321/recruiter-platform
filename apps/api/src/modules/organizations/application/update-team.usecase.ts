import { Injectable } from '@nestjs/common';
import type { TeamListItem, UpdateTeamRequest } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { OrgErrors } from '../domain/org-errors';
import { TeamsRepository } from '../infra/teams.repository';
import { PeopleService } from './people.service';
import { toTeamItems } from './team-mapper';

/** Rename a team, change its lead or replace its members (optimistic locking). */
@Injectable()
export class UpdateTeamUseCase {
  constructor(
    private readonly repository: TeamsRepository,
    private readonly people: PeopleService,
    private readonly audit: AuditService,
  ) {}

  async execute(id: string, input: UpdateTeamRequest): Promise<TeamListItem> {
    const actor = RequestContext.requireActor();
    const orgId = actor.orgId as string;
    const before = await this.repository.find(id, orgId);
    if (!before) throw OrgErrors.notFound('Team');
    if (input.leadUserId) {
      await this.people.assertInternalWithRole(
        input.leadUserId,
        'team_lead',
        'leadUserId',
        'team lead',
      );
    }
    if (input.memberIds) await this.people.assertInternalUsers(input.memberIds, 'memberIds');
    if (input.name && input.name !== before.name) {
      const clash = await this.repository.findByName(orgId, input.name);
      if (clash && clash.id !== id) throw OrgErrors.teamNameTaken();
    }

    const team = await this.repository.transaction(async (tx) => {
      const updated = await tx.team.updateMany({
        where: { id, orgId, version: input.version, deletedAt: null },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.leadUserId !== undefined ? { leadUserId: input.leadUserId } : {}),
          updatedBy: actor.userId,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) throw OrgErrors.versionConflict();
      if (input.memberIds)
        await this.repository.replaceMembers(id, input.memberIds, actor.userId, tx);
      await this.audit.record(
        {
          action: 'organizations.team.updated',
          entityType: 'team',
          entityId: id,
          before: {
            name: before.name,
            leadUserId: before.leadUserId,
            memberIds: before.members.map((m) => m.userId),
          },
          after: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.leadUserId !== undefined ? { leadUserId: input.leadUserId } : {}),
            ...(input.memberIds ? { memberIds: input.memberIds } : {}),
          },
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
