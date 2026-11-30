import { Injectable } from '@nestjs/common';
import {
  type CreateCandidateRequest,
  type InternalCandidateDetail,
  newId,
} from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateInputs } from './candidate-inputs.service';
import { candidateSnapshot, CandidateViews } from './candidate-views.service';
import { CandidateWriter } from './candidate-writer.service';

/**
 * FR-REC-07: a recruiter adds a candidate by hand. An email or phone that is already on file
 * answers 409 with the existing candidate's id, so the UI can open that profile instead.
 */
@Injectable()
export class CreateCandidateUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly inputs: CandidateInputs,
    private readonly writer: CandidateWriter,
    private readonly views: CandidateViews,
    private readonly audit: AuditService,
  ) {}

  async execute(input: CreateCandidateRequest): Promise<InternalCandidateDetail> {
    const actor = this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const { email, phone, ...patch } = input;
    const contact = { email: email ?? null, phone: phone ?? null };
    const columns = await this.inputs.columns(patch);
    const links = await this.inputs.links(patch);
    const id = newId();

    try {
      const row = await this.repository.transaction(async (tx) => {
        await this.writer.assertContactsFree(orgId, contact, tx);
        await this.repository.create(
          {
            ...columns,
            id,
            orgId,
            fullName: patch.fullName,
            ...contact,
            source: 'manual',
            createdBy: actor.userId,
            updatedBy: actor.userId,
          },
          tx,
        );
        await this.repository.replaceLinks(id, links, tx);
        const created = await this.writer.finish(id, orgId, 'candidate.created', tx);
        await this.audit.record(
          {
            action: 'candidates.candidate.created',
            entityType: 'candidate',
            entityId: id,
            after: candidateSnapshot(created),
          },
          tx,
        );
        return created;
      });
      return this.views.internal(row, this.access.internalRights());
    } catch (error) {
      // Someone added the same person a moment ago: answer with their id like the check would.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        await this.writer.assertContactsFree(orgId, contact, this.repository.db);
      }
      throw error;
    }
  }
}
