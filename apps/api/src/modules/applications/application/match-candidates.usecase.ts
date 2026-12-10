import { Injectable } from '@nestjs/common';
import type { JobMatch, MatchQuery } from '@recruit/contracts';
import { CandidateDirectory, CandidateMatcher } from '../../candidates';
import { JobGate } from '../../jobs';
import { scoreMatch } from '../domain/match-score';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';

/**
 * FR-REC-06: the best candidates in our database for a job, ranked with reasons. Candidates
 * already on the job are left out; the recruiter tags the ones they want.
 */
@Injectable()
export class MatchCandidatesUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly matcher: CandidateMatcher,
    private readonly candidates: CandidateDirectory,
  ) {}

  async execute(jobId: string, query: MatchQuery): Promise<JobMatch[]> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.create');
    const profile = await this.jobs.matchProfile(job);
    const onJob = await this.repository.candidateIdsOnJob(await this.access.tenantId(), job.id);
    const hits = await this.matcher.match({
      title: profile.title,
      text: profile.text,
      minExpMonths: profile.minExpMonths,
      maxExpMonths: profile.maxExpMonths,
      skills: profile.skills.map((s) => ({ id: s.id, mustHave: s.mustHave })),
      locationIds: profile.locationIds,
      exclude: onJob,
      // Fetch a few more than asked: some may be gone from the database since indexing.
      limit: query.limit + 10,
    });
    const top = Math.max(...hits.map((h) => h.score), 1);
    const cards = await this.candidates.cards(hits.map((h) => h.id));
    return hits
      .flatMap((h) => {
        const card = cards.get(h.id);
        if (!card) return [];
        return [{ candidate: card, ...scoreMatch(profile, card, h.score / top) }];
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, query.limit);
  }
}
