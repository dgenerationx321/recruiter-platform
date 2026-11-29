import { Injectable } from '@nestjs/common';
import type {
  ClientJobListItem,
  ClientJobStatus,
  InternalJobListItem,
  JobStatus,
  ListClientJobsQuery,
  ListInternalJobsQuery,
  Page,
} from '@recruit/contracts';
import { JobsRepository } from '../infra/jobs.repository';
import { JobAccess } from './job-access.service';
import { JobViews } from './job-views.service';

/** Each client status stands for one or two job statuses (Closed = Filled + Cancelled). */
const CLIENT_STATUS_FILTER: Record<ClientJobStatus, JobStatus[]> = {
  draft: ['draft'],
  pending_approval: ['pending_approval'],
  changes_requested: ['changes_requested'],
  live: ['live'],
  on_hold: ['on_hold'],
  closed: ['filled', 'cancelled'],
};

/**
 * Job lists for each portal, newest first. Internal users see the jobs their read scope reaches
 * (FR-REC-01 "my jobs" with ?assigned=me); clients see their own company's jobs (FR-CLI-05).
 */
@Injectable()
export class ListJobsUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly access: JobAccess,
    private readonly views: JobViews,
  ) {}

  async internal(query: ListInternalJobsQuery): Promise<Page<InternalJobListItem>> {
    const actor = this.access.actor('internal');
    const rows = await this.list({
      q: query.q,
      statuses: query.status,
      clientOrgId: query.clientOrgId,
      priority: query.priority,
      assignedTo: query.assigned === 'me' ? actor.userId : undefined,
      cursor: query.cursor,
      limit: query.limit,
    });
    return this.page(rows, query.limit, (page) => this.views.internalList(page));
  }

  async client(query: ListClientJobsQuery): Promise<Page<ClientJobListItem>> {
    this.access.actor('client');
    const rows = await this.list({
      q: query.q,
      statuses: query.status?.flatMap((status) => CLIENT_STATUS_FILTER[status]),
      cursor: query.cursor,
      limit: query.limit,
    });
    return this.page(rows, query.limit, (page) => this.views.clientList(page));
  }

  private async list(filter: Omit<Parameters<JobsRepository['list']>[1], 'scope'>) {
    const scope = await this.access.scopeFor('jobs.job.read');
    if (!scope) return [];
    return this.repository.list(await this.access.tenantId(), { ...filter, scope });
  }

  private async page<R extends { id: string }, T>(
    rows: R[],
    limit: number,
    map: (page: R[]) => Promise<T[]>,
  ): Promise<Page<T>> {
    const page = rows.slice(0, limit);
    return {
      items: await map(page),
      nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
