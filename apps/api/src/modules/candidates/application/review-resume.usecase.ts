import { Injectable } from '@nestjs/common';
import type { CandidateDocumentItem, ReviewResumeRequest } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { CandidateErrors } from '../domain/candidate-errors';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { documentItem } from './candidate-views.service';
import { MyCandidate } from './my-candidate.service';

/**
 * The candidate has gone through the parsed details: applied what they wanted (through the
 * profile update) or dismissed them. The portal stops offering the suggestion afterwards.
 */
@Injectable()
export class ReviewResumeUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly mine: MyCandidate,
    private readonly audit: AuditService,
  ) {}

  async execute(documentId: string, input: ReviewResumeRequest): Promise<CandidateDocumentItem> {
    this.access.actor('candidate');
    const candidate = await this.mine.load();
    const doc = await this.repository.findDocument(candidate.id, documentId);
    if (!doc) throw CandidateErrors.documentNotFound();
    if (doc.parseStatus !== 'parsed') throw CandidateErrors.notParsed();
    if (!doc.reviewedAt) {
      await this.repository.transaction(async (tx) => {
        await this.repository.markReviewed(doc.id, tx);
        await this.audit.record(
          {
            action: 'candidates.resume.reviewed',
            entityType: 'candidate',
            entityId: candidate.id,
            orgId: candidate.orgId,
            after: { documentId: doc.id, decision: input.decision },
          },
          tx,
        );
      });
    }
    const updated = await this.repository.findDocument(candidate.id, documentId);
    if (!updated) throw CandidateErrors.documentNotFound();
    return documentItem(updated);
  }
}
