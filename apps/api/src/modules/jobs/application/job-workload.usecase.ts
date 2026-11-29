import { Injectable } from '@nestjs/common';
import type { AssignmentRole, JobWorkloadItem } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { UserDirectory } from '../../auth';
import { currentScope } from '../../iam';
import { TeamDirectory } from '../../organizations';
import { WORKLOAD_ROLES } from '../domain/assignment-rules';
import { JobsRepository } from '../infra/jobs.repository';
import { JobAccess } from './job-access.service';

/**
 * FR-REC-04 workload: open (live or on-hold) jobs per person, so leads can balance assignments.
 * Team leads see their team and platform admins everyone who can work a job, including people
 * with nothing assigned.
 */
@Injectable()
export class JobWorkloadUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly access: JobAccess,
    private readonly teams: TeamDirectory,
    private readonly directory: UserDirectory,
  ) {}

  async execute(): Promise<JobWorkloadItem[]> {
    const actor = this.access.actor('internal');
    const scope = currentScope('jobs.assignment.manage');
    const people =
      scope === 'all' || scope === 'org'
        ? undefined
        : scope === 'team'
          ? await this.teams.memberIdsLedBy(actor.userId)
          : [RequestContext.requireActor().userId];

    const rows = await this.repository.workload(await this.access.tenantId(), people);
    const totals = new Map<string, Omit<JobWorkloadItem, 'user'>>();
    const empty = () => ({ recruiter: 0, screener: 0, lead: 0, live: 0, onHold: 0, openings: 0 });
    // Show people with nothing assigned too: they are who a lead assigns to next.
    const everyone =
      people ??
      (await this.directory.internalWithRoles(WORKLOAD_ROLES, { limit: 200 })).map((u) => u.id);
    for (const id of everyone) totals.set(id, empty());
    for (const row of rows) {
      const total = totals.get(row.userId) ?? empty();
      total[row.role as AssignmentRole] += 1;
      if (row.job.status === 'live') {
        total.live += 1;
        total.openings += row.job.openings;
      } else {
        total.onHold += 1;
      }
      totals.set(row.userId, total);
    }

    const users = await this.directory.findMany([...totals.keys()]);
    return [...totals]
      .flatMap(([userId, total]) => {
        const user = users.get(userId);
        if (!user || user.userType !== 'internal' || user.status === 'disabled') return [];
        return [{ user: { id: user.id, fullName: user.fullName, email: user.email }, ...total }];
      })
      .sort(
        (a, b) =>
          b.live + b.onHold - (a.live + a.onHold) ||
          (a.user.fullName ?? '').localeCompare(b.user.fullName ?? ''),
      );
  }
}
