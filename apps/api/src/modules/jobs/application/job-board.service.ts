import { Injectable } from '@nestjs/common';
import type { PublicJobListItem } from '@recruit/contracts';
import { ClientDirectory } from '../../organizations';
import type { RecommendInput } from '../domain/job-board-query';
import { JobBoardSearch } from '../infra/job-board-search';
import { JobsRepository } from '../infra/jobs.repository';
import { PublicJobViews } from './public-job-views.service';

/**
 * The job board for other modules (applications' recommendations): board jobs by id, and jobs
 * that fit a candidate's profile. Only jobs still on the board are returned.
 */
@Injectable()
export class JobBoard {
  constructor(
    private readonly search: JobBoardSearch,
    private readonly repository: JobsRepository,
    private readonly clients: ClientDirectory,
    private readonly views: PublicJobViews,
  ) {}

  async byIds(ids: string[]): Promise<PublicJobListItem[]> {
    if (ids.length === 0) return [];
    const rows = await this.repository.listBoardByIds(
      await this.clients.platformOrgId(),
      ids,
      new Date(),
    );
    const byId = new Map(rows.map((r) => [r.id, r]));
    return this.views.list(
      ids.flatMap((id) => (byId.has(id) ? [byId.get(id) as (typeof rows)[number]] : [])),
    );
  }

  async recommend(input: RecommendInput): Promise<PublicJobListItem[]> {
    return this.byIds(await this.search.recommend(input));
  }
}
