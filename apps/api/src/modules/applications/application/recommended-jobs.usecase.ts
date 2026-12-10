import { Injectable } from '@nestjs/common';
import type { PublicJobListItem } from '@recruit/contracts';
import { CandidateDirectory } from '../../candidates';
import { JobBoard } from '../../jobs';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';

/**
 * FR-CAN-17: board jobs that fit the candidate's profile (skills, places, experience), leaving
 * out the ones they already applied to.
 */
@Injectable()
export class RecommendedJobsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly candidates: CandidateDirectory,
    private readonly board: JobBoard,
  ) {}

  async execute(limit = 12): Promise<PublicJobListItem[]> {
    this.access.actor('candidate');
    const me = await this.candidates.self();
    const profile = await this.candidates.profile(me.id);
    if (!profile) return [];
    const applied = await this.repository.db.application.findMany({
      where: { orgId: await this.access.tenantId(), candidateId: me.id },
      select: { jobId: true },
      take: 1_000,
    });
    const places = [
      ...(profile.currentLocation ? [profile.currentLocation.id] : []),
      ...profile.preferredLocations.map((l) => l.id),
    ];
    if (profile.skills.length === 0 && places.length === 0) return [];
    return this.board.recommend({
      skillIds: profile.skills.map((s) => s.id),
      locationIds: [...new Set(places)],
      expMonths: profile.totalExpMonths,
      exclude: applied.map((a) => a.jobId),
      size: limit,
    });
  }
}
