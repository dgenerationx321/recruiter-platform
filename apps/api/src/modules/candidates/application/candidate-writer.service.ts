import { Injectable } from '@nestjs/common';
import { profileScore } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { OutboxService } from '../../../infra/outbox.service';
import { CandidateErrors } from '../domain/candidate-errors';
import { contactClash, dateToDay, dedupeKey } from '../domain/candidate-rules';
import { type CandidateRecord, CandidatesRepository } from '../infra/candidates.repository';

/**
 * Steps every profile write shares: the contact uniqueness check, recomputing the derived
 * columns (completeness score, dedupe key, possible duplicate) and publishing the change.
 */
@Injectable()
export class CandidateWriter {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly outbox: OutboxService,
  ) {}

  /** Dedupe rule 1: refuses an email or phone that another candidate already has. */
  async assertContactsFree(
    orgId: string,
    contact: { email?: string | null | undefined; phone?: string | null | undefined },
    db: DbClient,
    selfId?: string,
  ): Promise<void> {
    const clash = contactClash(
      contact,
      await this.repository.contactHolders(orgId, contact, db),
      selfId,
    );
    if (clash) throw CandidateErrors.duplicate(clash.field, clash.candidateId);
  }

  /** Re-reads the profile after a change, updates derived columns and returns the result. */
  async finish(
    id: string,
    orgId: string,
    event: 'candidate.created' | 'candidate.updated',
    db: DbClient,
  ): Promise<CandidateRecord> {
    const row = await this.repository.find(id, orgId, db);
    if (!row) throw CandidateErrors.notFound();
    const key = dedupeKey(row.fullName, dateToDay(row.dob));
    const duplicate = key ? await this.repository.findByDedupeKey(orgId, key, id, db) : null;
    const derived = {
      profileScore: profileScore({
        fullName: row.fullName,
        hasContact: Boolean(row.email || row.phone),
        headline: row.headline,
        currentTitle: row.currentTitle,
        totalExpMonths: row.totalExpMonths,
        experiences: row.experiences.length,
        educations: row.educations.length,
        skills: row.skills.length,
        currentCtcPaise: row.currentCtcPaise,
        expectedCtcPaise: row.expectedCtcPaise,
        noticeDays: row.noticeDays,
        currentLocationId: row.currentLocationId,
        preferredLocations: row.preferredLocations.length,
        hasResume: row.documents.some((d) => d.docType === 'resume'),
      }),
      dedupeKey: key,
      possibleDuplicateOfId: duplicate?.id ?? null,
    };
    if (
      derived.profileScore !== row.profileScore ||
      derived.dedupeKey !== row.dedupeKey ||
      derived.possibleDuplicateOfId !== row.possibleDuplicateOfId
    ) {
      await this.repository.setDerived(id, derived, db);
      Object.assign(row, derived);
    }
    await this.outbox.enqueue(db, {
      type: event,
      aggregateType: 'candidate',
      aggregateId: id,
      payload: { v: 1, candidateId: id },
    });
    return row;
  }
}
