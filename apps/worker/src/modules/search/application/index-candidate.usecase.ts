import { Injectable } from '@nestjs/common';
import { isSearchable, toCandidateDocument } from '../domain/candidate-document';
import { CandidateIndex } from '../infra/candidate-index';
import { CandidateSourceRepository } from '../infra/candidate-source.repository';
import type { IndexResult } from './index-job.usecase';

/**
 * Brings one candidate's search document in line with MySQL, rebuilt from the current row on
 * every event. Deleted and hidden profiles are removed from the index.
 */
@Injectable()
export class IndexCandidateUseCase {
  constructor(
    private readonly candidates: CandidateSourceRepository,
    private readonly index: CandidateIndex,
  ) {}

  async execute(candidateId: string): Promise<IndexResult> {
    const candidate = await this.candidates.load(candidateId);
    if (!candidate || !isSearchable(candidate)) {
      await this.index.remove(candidateId);
      return 'removed';
    }
    return this.index.put(toCandidateDocument(candidate), candidate.version);
  }
}
