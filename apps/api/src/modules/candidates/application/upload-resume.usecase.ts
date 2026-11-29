import { Injectable } from '@nestjs/common';
import { type CandidateDocumentItem, newId } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { OutboxService } from '../../../infra/outbox.service';
import { FileStore, type IncomingFile } from '../../files';
import { CandidateErrors } from '../domain/candidate-errors';
import { type CandidateRecord, CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateLoader } from './candidate-loader.service';
import { documentItem } from './candidate-views.service';
import { CandidateWriter } from './candidate-writer.service';
import { MyCandidate } from './my-candidate.service';

/**
 * FR-CAN-02 and FR-REC-07: a resume upload. The file goes to the private bucket, the newest
 * resume becomes the primary one, and `resume.uploaded` sends it to the worker for the virus
 * scan and parsing. What the parser finds fills empty profile fields when our team uploaded it,
 * and waits for the candidate to confirm when they uploaded it themselves.
 */
@Injectable()
export class UploadResumeUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly loader: CandidateLoader,
    private readonly mine: MyCandidate,
    private readonly files: FileStore,
    private readonly writer: CandidateWriter,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async forSelf(file: IncomingFile | undefined): Promise<CandidateDocumentItem> {
    this.access.actor('candidate');
    return this.upload(await this.mine.load(), file, 'suggest');
  }

  async forInternal(
    candidateId: string,
    file: IncomingFile | undefined,
  ): Promise<CandidateDocumentItem> {
    this.access.actor('internal');
    return this.upload(await this.loader.load(candidateId), file, 'fill');
  }

  private async upload(
    candidate: CandidateRecord,
    file: IncomingFile | undefined,
    applyMode: 'fill' | 'suggest',
  ): Promise<CandidateDocumentItem> {
    const orgId = await this.access.tenantId();
    const uploaded = await this.files.uploadResume(file, orgId, `resumes/${candidate.id}`);
    const documentId = newId();
    const userId = RequestContext.requireActor().userId;

    await this.repository.transaction(async (tx) => {
      await this.files.record(uploaded, { type: 'candidate_document', id: documentId }, tx);
      await this.repository.demoteResumes(candidate.id, tx);
      await this.repository.addDocument(
        {
          id: documentId,
          candidateId: candidate.id,
          fileId: uploaded.id,
          docType: 'resume',
          isPrimary: true,
          applyMode,
          uploadedBy: userId,
        },
        tx,
      );
      if (applyMode === 'suggest') {
        await tx.candidate.update({
          where: { id: candidate.id },
          data: { lastActiveAt: new Date() },
        });
      }
      await this.audit.record(
        {
          action: 'candidates.resume.uploaded',
          entityType: 'candidate',
          entityId: candidate.id,
          orgId,
          after: { documentId, mime: uploaded.mime, size: uploaded.size },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'resume.uploaded',
        aggregateType: 'candidate_document',
        aggregateId: documentId,
        payload: { v: 1, documentId, candidateId: candidate.id },
      });
      await this.writer.finish(candidate.id, orgId, 'candidate.updated', tx);
    });

    const doc = await this.repository.findDocument(candidate.id, documentId);
    if (!doc) throw CandidateErrors.documentNotFound();
    return documentItem(doc);
  }
}
