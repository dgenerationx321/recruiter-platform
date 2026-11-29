import { Injectable } from '@nestjs/common';
import { cleanParsedResume, ParsedResumeSchema, type StoredResumeParse } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { OutboxWriter } from '../../../infra/infra.module';
import { AiGateway } from '../../ai-gateway';
import { FileScanner } from '../../files';
import { fillEmptyFields } from '../domain/profile-fill';
import { MAX_PARSE_CHARS, MIN_TEXT_CHARS, normalizeText, textHash } from '../domain/resume-text';
import {
  RESUME_PROMPT_VERSION,
  RESUME_SYSTEM_PROMPT,
  resumeUserMessage,
} from '../domain/resume-prompt';
import { rulesParse } from '../domain/rules-parser';
import { Vocabulary } from '../domain/vocabulary';
import { ResumeRepository } from '../infra/resume-repository';
import { TextExtractor, UnreadableFileError } from '../infra/text-extractor';

export type ParseOutcome = 'parsed' | 'reused' | 'failed' | 'rejected' | 'skipped' | 'missing';

/** Shown to people on the document; worded for them, not for logs. */
export const PARSE_MESSAGES = {
  missing: 'The file could not be found. Upload it again.',
  infected: 'This file failed the virus check and was blocked.',
  unreadable: 'This file could not be opened. Save it again as PDF or DOCX and upload it.',
  noText: 'No text was found in this file. It may be a scanned image; upload a text PDF or DOCX.',
  gaveUp: 'The details could not be read automatically. Fill them in by hand.',
} as const;

/**
 * FR-CAN-02 / FR-REC-07: scan, extract, parse and store one uploaded resume. For uploads by our
 * team the result fills the profile's empty fields; for the candidate's own uploads it waits as
 * a suggestion they confirm in the portal. Safe to run twice: a finished document is skipped.
 */
@Injectable()
export class ParseResumeUseCase {
  constructor(
    private readonly repository: ResumeRepository,
    private readonly scanner: FileScanner,
    private readonly extractor: TextExtractor,
    private readonly ai: AiGateway,
    private readonly outbox: OutboxWriter,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  async execute(documentId: string): Promise<ParseOutcome> {
    const doc = await this.repository.loadDocument(documentId);
    if (!doc) return 'missing';
    if (doc.parseStatus !== 'queued') return 'skipped';

    const file = await this.scanner.fetchScanned(doc.fileId);
    if (!file) return this.fail(documentId, 'failed', PARSE_MESSAGES.missing);
    if (file.status === 'infected')
      return this.fail(documentId, 'rejected', PARSE_MESSAGES.infected);

    let text: string;
    try {
      text = normalizeText(await this.extractor.extract(file.bytes, file.mime));
    } catch (error) {
      if (error instanceof UnreadableFileError) {
        return this.fail(documentId, 'failed', PARSE_MESSAGES.unreadable);
      }
      throw error;
    }
    if (text.length < MIN_TEXT_CHARS) return this.fail(documentId, 'failed', PARSE_MESSAGES.noText);

    const hash = textHash(text);
    const reused = await this.repository.parsedByHash(hash, documentId);
    const parse = reused ?? (await this.parse(text, documentId));

    await this.repository.transaction(async (tx) => {
      const saved = await this.repository.saveParse(documentId, parse, text, hash, tx);
      if (!saved) return;
      let duplicateOf: string | null = null;
      if (doc.applyMode === 'fill') {
        const patch = fillEmptyFields(this.repository.fillTarget(doc), parse);
        // Dedupe rule 1: a contact that belongs to someone else stays off this profile and
        // flags it as a possible duplicate of that candidate instead.
        const holders = await this.repository.contactHolders(
          doc.candidate.orgId,
          { email: patch.columns.email, phone: patch.columns.phone },
          tx,
        );
        const holder = holders.find((h) => h.id !== doc.candidateId);
        if (holder) {
          if (holder.email === patch.columns.email) delete patch.columns.email;
          if (holder.phone === patch.columns.phone) delete patch.columns.phone;
          duplicateOf = holder.id;
        }
        await this.repository.applyFill(doc.candidateId, patch, tx);
      }
      await this.repository.refreshDerived(doc.candidateId, tx, duplicateOf);
      const ids = { v: 1 as const, documentId, candidateId: doc.candidateId };
      await this.outbox.enqueue(tx, {
        type: 'resume.parsed',
        aggregateType: 'candidate_document',
        aggregateId: documentId,
        payload: ids,
      });
      if (doc.applyMode === 'fill') {
        await this.outbox.enqueue(tx, {
          type: 'candidate.updated',
          aggregateType: 'candidate',
          aggregateId: doc.candidateId,
          payload: { v: 1, candidateId: doc.candidateId },
        });
      }
    });
    return reused ? 'reused' : 'parsed';
  }

  /** After the last retry: the document shows that it needs filling in by hand. */
  async giveUp(documentId: string): Promise<void> {
    await this.repository.markOutcome(documentId, 'failed', PARSE_MESSAGES.gaveUp);
  }

  private async parse(text: string, documentId: string): Promise<StoredResumeParse> {
    const { skills, cities } = await this.repository.vocabularies();
    const skillVocabulary = new Vocabulary(skills);
    const input = text.slice(0, MAX_PARSE_CHARS);
    const { output } = await this.ai.structured({
      feature: 'resume_parse',
      promptVersion: RESUME_PROMPT_VERSION,
      model: this.env.AI_RESUME_PARSE_MODEL,
      system: RESUME_SYSTEM_PROMPT,
      input: resumeUserMessage(input),
      schema: ParsedResumeSchema,
      maxTokens: 8_000,
      entity: { type: 'candidate_document', id: documentId },
      rules: () => rulesParse(input, skillVocabulary, new Map(skills.map((s) => [s.id, s.name]))),
    });
    const resume = cleanParsedResume(output);
    return {
      v: 1,
      resume,
      skillMatches: resume.skills.map((s) => ({
        name: s.name,
        skillId: skillVocabulary.match(s.name),
      })),
      currentLocationId: resume.currentCity
        ? new Vocabulary(cities).match(resume.currentCity)
        : null,
    };
  }

  private async fail(
    documentId: string,
    status: 'failed' | 'rejected',
    message: string,
  ): Promise<ParseOutcome> {
    await this.repository.markOutcome(documentId, status, message);
    return status;
  }
}
