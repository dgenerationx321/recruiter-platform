import { Injectable } from '@nestjs/common';
import type { CandidateSearchResult, SearchCandidatesRequest } from '@recruit/contracts';
import { MasterRefs } from '../../masters';
import { CandidateSearch } from '../infra/candidate-search';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateViews } from './candidate-views.service';

/**
 * FR-REC-05: candidate database search on Elasticsearch. The index finds and ranks; the rows
 * shown come from the database, so a result is never staler than the profile (and contact
 * details stay masked the same way as everywhere else).
 */
@Injectable()
export class SearchCandidatesUseCase {
  constructor(
    private readonly search: CandidateSearch,
    private readonly repository: CandidatesRepository,
    private readonly masters: MasterRefs,
    private readonly access: CandidateAccess,
    private readonly views: CandidateViews,
  ) {}

  async execute(request: SearchCandidatesRequest): Promise<CandidateSearchResult> {
    this.access.actor('internal');
    const orgId = await this.access.tenantId();
    // A picked state matches everyone in or wanting to move to any of its cities.
    const places = await this.masters.resolve('locations', request.locationIds);
    const picked = [...places.values()];
    const page = await this.search.search(request, {
      cityIds: picked.filter((p) => p.kind !== 'state').map((p) => p.id),
      stateNames: picked.filter((p) => p.kind === 'state').map((p) => p.name),
    });

    const rows = await this.repository.listByIds(orgId, page.ids);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ordered = page.ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
    const items = await this.views.list(ordered);
    return {
      items: items.map((item) => ({ ...item, highlights: page.highlights.get(item.id) ?? [] })),
      total: page.total,
      totalIsLowerBound: page.totalIsLowerBound,
      page: request.page,
      pageSize: request.pageSize,
    };
  }
}
