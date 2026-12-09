import { Injectable } from '@nestjs/common';
import type { JobBoardQuery, JobBoardResult } from '@recruit/contracts';
import { ClientDirectory } from '../../organizations';
import { JobBoardSearch } from '../infra/job-board-search';
import { JobsRepository } from '../infra/jobs.repository';
import { PublicJobViews } from './public-job-views.service';

/**
 * FR-CAN-04: the public job board. Elasticsearch finds and orders the ids; the rows come from
 * the database, so a job that closed a moment ago is not shown even before the index catches up.
 */
@Injectable()
export class SearchJobBoardUseCase {
  constructor(
    private readonly search: JobBoardSearch,
    private readonly repository: JobsRepository,
    private readonly clients: ClientDirectory,
    private readonly views: PublicJobViews,
  ) {}

  async execute(query: JobBoardQuery): Promise<JobBoardResult> {
    const page = await this.search.search(query);
    const orgId = await this.clients.platformOrgId();
    const rows = await this.repository.listBoardByIds(orgId, page.ids, new Date());
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = page.ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
    return {
      items: await this.views.list(ordered),
      total: page.total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
