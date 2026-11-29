import { Injectable } from '@nestjs/common';
import { CandidateErrors } from '../domain/candidate-errors';
import { type CandidateRecord, CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';

/**
 * Loads a candidate for our team. Every internal user with candidate access may read the whole
 * database (scope "all" in the role matrix); contact details stay masked until revealed.
 */
@Injectable()
export class CandidateLoader {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
  ) {}

  async load(id: string): Promise<CandidateRecord> {
    this.access.actor('internal');
    const row = await this.repository.find(id, await this.access.tenantId());
    if (!row) throw CandidateErrors.notFound();
    return row;
  }
}
