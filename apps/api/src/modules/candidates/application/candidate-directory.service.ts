import { Injectable } from '@nestjs/common';
import type { ApplicationCandidate, CandidateProfile } from '@recruit/contracts';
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

  /**
   * The full profile for another module to show in part (a client's view of a submission).
   * Callers decide what to hide; contact details are separate, in `contact`.
   */
  async profile(id: string): Promise<Omit<CandidateProfile, 'email' | 'phone'> | null> {
    const row = await this.repository.find(id, await this.access.tenantId());
    if (!row) return null;
    const { email: _email, phone: _phone, ...rest } = await this.views.profile(row);
    return rest;
  }

  /**
   * Names, addresses and logins of several candidates, for a module that sends them messages
   * the person was allowed to send (FR-REC-14). Not for showing contact details.
   */
  async contacts(
    ids: string[],
  ): Promise<
    Map<
      string,
      { fullName: string | null; email: string | null; phone: string | null; userId: string | null }
    >
  > {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.repository.contacts(await this.access.tenantId(), unique);
    return new Map(rows.map(({ id, ...rest }) => [id, rest]));
  }

  /** Contact details, for a reveal the caller has already authorised and will log. */
  async contact(id: string): Promise<{ email: string | null; phone: string | null } | null> {
    const row = await this.repository.find(id, await this.access.tenantId());
    return row ? { email: row.email, phone: row.phone } : null;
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

  /** The profile linked to a candidate login, for reads outside a request (calendar feeds). */
  async idForUser(userId: string, orgId: string): Promise<string | null> {
    return (await this.repository.findByUser(userId, orgId))?.id ?? null;
  }
}
