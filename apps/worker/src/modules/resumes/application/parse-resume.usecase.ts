import { Injectable } from '@nestjs/common';
import { ResumeRepository } from '../infra/resume-repository';
import { PARSE_MESSAGES, ResumeIntake } from './resume-intake.service';

export { PARSE_MESSAGES } from './resume-intake.service';

export type ParseOutcome = 'parsed' | 'reused' | 'failed' | 'rejected' | 'skipped' | 'missing';

/**
 * FR-CAN-02 / FR-REC-07: scan, extract, parse and store one uploaded resume. For uploads by our
 * team the result fills the profile's empty fields; for the candidate's own uploads it waits as
 * a suggestion they confirm in the portal. Safe to run twice: a finished document is skipped.
 */
@Injectable()
export class ParseResumeUseCase {
  constructor(
    private readonly repository: ResumeRepository,
    private readonly intake: ResumeIntake,
  ) {}

  async execute(documentId: string): Promise<ParseOutcome> {
    const doc = await this.repository.loadDocument(documentId);
    if (!doc) return 'missing';
    if (doc.parseStatus !== 'queued') return 'skipped';

    const read = await this.intake.readFile(
      doc.fileId,
      { type: 'candidate_document', id: documentId },
      documentId,
    );
    if (!read.ok) {
      await this.repository.markOutcome(documentId, read.status, read.message);
      return read.status;
    }
    await this.repository.transaction((tx) => this.intake.apply(documentId, read, tx));
    return read.reused ? 'reused' : 'parsed';
  }

  /** After the last retry: the document shows that it needs filling in by hand. */
  async giveUp(documentId: string): Promise<void> {
    await this.repository.markOutcome(documentId, 'failed', PARSE_MESSAGES.gaveUp);
  }
}
