import { Injectable } from '@nestjs/common';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { OrgErrors } from '../domain/org-errors';
import { TeamsRepository } from '../infra/teams.repository';

@Injectable()
export class DeleteTeamUseCase {
  constructor(
    private readonly repository: TeamsRepository,
    private readonly audit: AuditService,
  ) {}

  /** Soft delete; memberships are removed so nobody stays in a team that no longer exists. */
  async execute(id: string): Promise<void> {
    const actor = RequestContext.requireActor();
    const orgId = actor.orgId as string;
    const team = await this.repository.find(id, orgId);
    if (!team) throw OrgErrors.notFound('Team');
    await this.repository.transaction(async (tx) => {
      await tx.team.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          name: `${team.name} (deleted ${id.slice(-6)})`,
          updatedBy: actor.userId,
        },
      });
      await tx.teamMember.deleteMany({ where: { teamId: id } });
      await this.audit.record(
        {
          action: 'organizations.team.deleted',
          entityType: 'team',
          entityId: id,
          before: { name: team.name },
        },
        tx,
      );
    });
  }
}
