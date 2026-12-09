import { Injectable } from '@nestjs/common';
import type { ApplicationCandidate } from '@recruit/contracts';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateViews } from './candidate-views.service';
import { MyCandidate } from './my-candidate.service';

/**
 * What other modules may know about candidates (applications today): card summaries without
 * contact details, which ids exist, and the signed-in candidate's own profile basics.
 */
@Injectable()
export class CandidateDirectory {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly views: CandidateViews,
    private readonly mine: MyCandidate,
  ) {}

  async cards(ids: string[]): Promise<Map<string, ApplicationCandidate>> {
    const orgId = await this.access.tenantId();
    const rows = await this.repository.listForPipeline(orgId, [...new Set(ids)]);
    const items = await this.views.list(rows);
    return new Map(
      items.map((c) => [
        c.id,
        {
          id: c.id,
          fullName: c.fullName,
          headline: c.headline,
          currentTitle: c.currentTitle,
          currentCompany: c.currentCompany,
          totalExpMonths: c.totalExpMonths,
          expectedCtcPaise: c.expectedCtcPaise,
          noticeDays: c.noticeDays,
          location: c.currentLocation?.name ?? null,
          skills: c.skills,
        },
      ]),
    );
  }

  /** The ids, of those given, that are live profiles. */
  async existing(ids: string[]): Promise<Set<string>> {
    const orgId = await this.access.tenantId();
    const rows = await this.repository.listForPipeline(orgId, ids);
    return new Set(rows.map((r) => r.id));
  }

  /** The signed-in candidate's profile (created on first use), for applying. */
  async self(): Promise<{ id: string; fullName: string | null; hasResume: boolean }> {
    const row = await this.mine.load();
    return {
      id: row.id,
      fullName: row.fullName,
      // Documents are loaded without deleted ones.
      hasResume: row.documents.some((d) => d.docType === 'resume'),
    };
  }
}
