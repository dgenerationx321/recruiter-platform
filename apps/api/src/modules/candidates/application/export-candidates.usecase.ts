import { HttpStatus, Injectable } from '@nestjs/common';
import {
  EXPORT_LIMITS,
  type ExportJobItem,
  type SearchCandidatesRequest,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { ExportJobs } from '../../exports';
import { currentScope } from '../../iam';
import { MasterRefs } from '../../masters';
import { CandidateSearch } from '../infra/candidate-search';
import { CandidateAccess } from './candidate-access.service';

const PAGE = 500;

/**
 * FR-PLT-07: the candidates a search finds, as a spreadsheet. The ids are fixed now, with the
 * same search people see, so the file matches the screen; contact details go in only for people
 * allowed to reveal them.
 */
@Injectable()
export class ExportCandidatesUseCase {
  constructor(
    private readonly search: CandidateSearch,
    private readonly masters: MasterRefs,
    private readonly access: CandidateAccess,
    private readonly exports: ExportJobs,
  ) {}

  async execute(request: SearchCandidatesRequest): Promise<ExportJobItem> {
    this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const places = [...(await this.masters.resolve('locations', request.locationIds)).values()];
    const locations = {
      cityIds: places.filter((p) => p.kind !== 'state').map((p) => p.id),
      stateNames: places.filter((p) => p.kind === 'state').map((p) => p.name),
    };
    const ids: string[] = [];
    for (let page = 1; ids.length < EXPORT_LIMITS.maxRows; page++) {
      const found = await this.search.search({ ...request, page, pageSize: PAGE }, locations);
      ids.push(...found.ids);
      if (found.ids.length < PAGE) break;
    }
    if (ids.length === 0) {
      throw new AppError('EXPORT_EMPTY', 'No candidates match these filters', {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }
    const candidateIds = ids.slice(0, EXPORT_LIMITS.maxRows);
    const includeContact = Boolean(currentScope('candidates.contact.reveal'));
    const { page: _page, pageSize: _size, ...filters } = request;
    return this.exports.start({
      orgId,
      label: request.keywords ? `Candidates: ${request.keywords.slice(0, 80)}` : 'Candidates',
      params: { kind: 'candidates', candidateIds, includeContact },
      totalRows: candidateIds.length,
      audit: { filters, includeContact },
    });
  }
}
