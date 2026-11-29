import { Injectable } from '@nestjs/common';
import type { AssigneeOption, ListAssigneesQuery } from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { currentScope } from '../../iam';
import { TeamDirectory } from '../../organizations';
import { ASSIGNABLE_ROLES } from '../domain/assignment-rules';
import { JobAccess } from './job-access.service';

/**
 * FR-REC-04: people who can take a job role, for the assignment picker. Team leads pick from
 * their own teams; account managers and admins from everyone holding a suitable role.
 */
@Injectable()
export class ListAssigneesUseCase {
  constructor(
    private readonly access: JobAccess,
    private readonly directory: UserDirectory,
    private readonly teams: TeamDirectory,
  ) {}

  async execute(query: ListAssigneesQuery): Promise<AssigneeOption[]> {
    const actor = this.access.actor('internal');
    const roleKeys = [...ASSIGNABLE_ROLES[query.role], 'super_admin'];
    const team =
      currentScope('jobs.assignment.manage') === 'team'
        ? new Set(await this.teams.memberIdsLedBy(actor.userId))
        : null;
    // Over-fetch when narrowing to a team so the page is still full after filtering.
    const people = await this.directory.internalWithRoles(roleKeys, {
      q: query.q,
      limit: team ? 200 : query.limit,
    });
    return people
      .filter((person) => !team || team.has(person.id))
      .slice(0, query.limit)
      .map((person) => ({
        user: { id: person.id, fullName: person.fullName, email: person.email },
        roles: person.roleKeys,
      }));
  }
}
