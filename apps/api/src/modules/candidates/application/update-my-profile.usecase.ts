import { Injectable } from '@nestjs/common';
import type { CandidateProfile, UpdateCandidateProfileRequest } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { CandidateErrors } from '../domain/candidate-errors';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateInputs } from './candidate-inputs.service';
import { candidateSnapshot, CandidateViews } from './candidate-views.service';
import { CandidateWriter } from './candidate-writer.service';
import { MyCandidate } from './my-candidate.service';

/** FR-CAN-03 and FR-CAN-16: the candidate edits their profile and its visibility. */
@Injectable()
export class UpdateMyProfileUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly mine: MyCandidate,
    private readonly inputs: CandidateInputs,
    private readonly writer: CandidateWriter,
    private readonly views: CandidateViews,
    private readonly audit: AuditService,
  ) {}

  async execute(input: UpdateCandidateProfileRequest): Promise<CandidateProfile> {
    const actor = this.access.actor('candidate');
    const orgId = await this.access.tenantId();
    const current = await this.mine.load();
    const { version, ...patch } = input;
    const columns = await this.inputs.columns(patch, current);
    const links = await this.inputs.links(patch, current);

    const row = await this.repository.transaction(async (tx) => {
      const ok = await this.repository.updateIfVersion(
        current.id,
        version,
        { ...columns, lastActiveAt: new Date(), updatedBy: actor.userId },
        tx,
      );
      if (!ok) throw CandidateErrors.versionConflict();
      await this.repository.replaceLinks(current.id, links, tx);
      const updated = await this.writer.finish(current.id, orgId, 'candidate.updated', tx);
      await this.audit.record(
        {
          action: 'candidates.profile.updated',
          entityType: 'candidate',
          entityId: current.id,
          orgId,
          before: candidateSnapshot(current),
          after: candidateSnapshot(updated),
        },
        tx,
      );
      return updated;
    });
    return this.views.profile(row);
  }
}
