import { Injectable } from '@nestjs/common';
import type { CandidateListItem, ListCandidatesQuery, Page } from '@recruit/contracts';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateViews } from './candidate-views.service';

/**
 * The candidate database, newest first, filtered by name, title or company. Full search with
 * skills, experience and CTC filters (FR-REC-05) runs on Elasticsearch in the next step.
 */
@Injectable()
export class ListCandidatesUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly views: CandidateViews,
  ) {}

  async execute(query: ListCandidatesQuery): Promise<Page<CandidateListItem>> {
    this.access.actor('internal');
    const rows = await this.repository.list(await this.access.tenantId(), query);
    const page = rows.slice(0, query.limit);
    return {
      items: await this.views.list(page),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }
}
