import { Injectable } from '@nestjs/common';
import type { DbClient } from '@recruit/db';
import { Vocabulary } from '../domain/vocabulary';
import { ResumeRepository } from '../infra/resume-repository';

/** Profile upkeep other worker modules share with the parser (bulk import, for one). */
@Injectable()
export class CandidateProfiles {
  constructor(private readonly repository: ResumeRepository) {}

  /** Skill and city names matched to master data by name or alias. */
  async vocabularies(): Promise<{ skills: Vocabulary; cities: Vocabulary }> {
    const { skills, cities } = await this.repository.vocabularies();
    return { skills: new Vocabulary(skills), cities: new Vocabulary(cities) };
  }

  /** Recomputes the completeness score and dedupe columns after a write. */
  refreshDerived(candidateId: string, db: DbClient): Promise<void> {
    return this.repository.refreshDerived(candidateId, db, null);
  }
}
