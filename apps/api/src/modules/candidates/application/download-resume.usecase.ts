import { Injectable } from '@nestjs/common';
import type { FileDownload } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { FileStore } from '../../files';
import { CandidateErrors } from '../domain/candidate-errors';
import { type CandidateRecord, CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { CandidateLoader } from './candidate-loader.service';
import { MyCandidate } from './my-candidate.service';

/**
 * A short-lived download link for a resume. When our team opens one it is a sensitive read and
 * goes to the audit log (NFR Audit); candidates download their own files freely.
 */
@Injectable()
export class DownloadResumeUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly loader: CandidateLoader,
    private readonly mine: MyCandidate,
    private readonly files: FileStore,
    private readonly audit: AuditService,
  ) {}

  async forSelf(documentId: string): Promise<FileDownload> {
    this.access.actor('candidate');
    return this.link(await this.mine.load(), documentId, false);
  }

  async forInternal(candidateId: string, documentId: string): Promise<FileDownload> {
    return this.link(await this.loader.load(candidateId), documentId, true);
  }

  private async link(
    candidate: CandidateRecord,
    documentId: string,
    audited: boolean,
  ): Promise<FileDownload> {
    const doc = await this.repository.findDocument(candidate.id, documentId);
    if (!doc) throw CandidateErrors.documentNotFound();
    const download = await this.files.downloadLink(doc.fileId, candidate.orgId);
    if (audited) {
      await this.audit.record({
        action: 'candidates.resume.downloaded',
        entityType: 'candidate',
        entityId: candidate.id,
        after: { documentId: doc.id },
      });
    }
    return download;
  }
}
