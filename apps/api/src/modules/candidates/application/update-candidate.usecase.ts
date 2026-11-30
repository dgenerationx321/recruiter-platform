import { Injectable } from '@nestjs/common';
import type { InternalCandidateDetail, UpdateCandidateRequest } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { CandidateErrors } from '../domain/candidate-errors';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateInputs } from './candidate-inputs.service';
import { CandidateLoader } from './candidate-loader.service';
import { candidateSnapshot, CandidateViews } from './candidate-views.service';
import { CandidateWriter } from './candidate-writer.service';

/** FR-REC-07: a recruiter corrects or completes a profile, contact details included. */
@Injectable()
export class UpdateCandidateUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly loader: CandidateLoader,
    private readonly inputs: CandidateInputs,
    private readonly writer: CandidateWriter,
    private readonly views: CandidateViews,
    private readonly audit: AuditService,
  ) {}

  async execute(id: string, input: UpdateCandidateRequest): Promise<InternalCandidateDetail> {
    const actor = this.access.actor('internal');
    const current = await this.loader.load(id);
    const { version, email, phone, ...patch } = input;
    const nextEmail = email === undefined ? current.email : email;
    const nextPhone = phone === undefined ? current.phone : phone;
    if (!nextEmail && !nextPhone) throw CandidateErrors.needsContact();
    const columns = await this.inputs.columns(patch, current);
    const links = await this.inputs.links(patch, current);
    const contactChanged = nextEmail !== current.email || nextPhone !== current.phone;

    try {
      const row = await this.repository.transaction(async (tx) => {
        if (contactChanged) {
          await this.writer.assertContactsFree(
            current.orgId,
            {
              email: nextEmail !== current.email ? nextEmail : undefined,
              phone: nextPhone !== current.phone ? nextPhone : undefined,
            },
            tx,
            id,
          );
        }
        const ok = await this.repository.updateIfVersion(
          id,
          version,
          {
            ...columns,
            ...(email !== undefined ? { email } : {}),
            ...(phone !== undefined ? { phone } : {}),
            updatedBy: actor.userId,
          },
          tx,
        );
        if (!ok) throw CandidateErrors.versionConflict();
        await this.repository.replaceLinks(id, links, tx);
        const updated = await this.writer.finish(id, current.orgId, 'candidate.updated', tx);
        await this.audit.record(
          {
            action: 'candidates.candidate.updated',
            entityType: 'candidate',
            entityId: id,
            before: candidateSnapshot(current),
            after: { ...candidateSnapshot(updated), contactChanged },
          },
          tx,
        );
        return updated;
      });
      return this.views.internal(row, this.access.internalRights());
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await this.writer.assertContactsFree(
          current.orgId,
          { email: nextEmail, phone: nextPhone },
          this.repository.db,
          id,
        );
      }
      throw error;
    }
  }
}
