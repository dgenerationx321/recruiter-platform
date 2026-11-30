import { Injectable } from '@nestjs/common';
import { cleanParsedResume, ParsedResumeSchema, type StoredResumeParse } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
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

/** Shown to people on the document or the import report; worded for them, not for logs. */
export const PARSE_MESSAGES = {
  missing: 'The file could not be found. Upload it again.',
  infected: 'This file failed the virus check and was blocked.',
  unreadable: 'This file could not be opened. Save it again as PDF or DOCX and upload it.',
  noText: 'No text was found in this file. It may be a scanned image; upload a text PDF or DOCX.',
  gaveUp: 'The details could not be read automatically. Fill them in by hand.',
} as const;

/** A resume read and parsed, or the reason it could not be. */
export type ResumeRead =
  | { ok: true; text: string; hash: string; parse: StoredResumeParse; reused: boolean }
  | { ok: false; status: 'failed' | 'rejected'; message: string };

/** What the AI ledger records the parse against. */
export interface ParseEntity {
  type: string;
  id: string;
}

/**
 * Reading resumes (FR-CAN-02) for the parse queue and for bulk import: scan, extract text,
 * parse (or reuse the parse of identical text), and apply the result to a document and its
 * profile.
 */
@Injectable()
export class ResumeIntake {
  constructor(
    private readonly repository: ResumeRepository,
    private readonly scanner: FileScanner,
    private readonly extractor: TextExtractor,
    private readonly ai: AiGateway,
    private readonly outbox: OutboxWriter,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  /** A stored upload: scanned first (once), then read. */
  async readFile(fileId: string, entity: ParseEntity, excludeDocumentId?: string) {
    const file = await this.scanner.fetchScanned(fileId);
    if (!file) return failed('failed', PARSE_MESSAGES.missing);
    if (file.status === 'infected') return failed('rejected', PARSE_MESSAGES.infected);
    return this.readBytes(file.bytes, file.mime, entity, excludeDocumentId);
  }

  /** Bytes already scanned, e.g. a resume inside a zip whose scan passed. */
  async readBytes(
    bytes: Buffer,
    mime: string,
    entity: ParseEntity,
    excludeDocumentId?: string,
  ): Promise<ResumeRead> {
    let text: string;
    try {
      text = normalizeText(await this.extractor.extract(bytes, mime));
    } catch (error) {
      if (error instanceof UnreadableFileError) return failed('failed', PARSE_MESSAGES.unreadable);
      throw error;
    }
    if (text.length < MIN_TEXT_CHARS) return failed('failed', PARSE_MESSAGES.noText);

    const hash = textHash(text);
    const reused = await this.repository.parsedByHash(hash, excludeDocumentId);
    const parse = reused ?? (await this.parse(text, entity));
    return { ok: true, text, hash, parse, reused: Boolean(reused) };
  }

  /**
   * Stores a successful read on a queued document. Uploads by our team fill the profile's empty
   * fields; the candidate's own wait as a suggestion. False when the document was already
   * finished by another run.
   */
  async apply(
    documentId: string,
    read: Extract<ResumeRead, { ok: true }>,
    tx: DbClient,
  ): Promise<boolean> {
    const doc = await this.repository.loadDocument(documentId, tx);
    if (!doc) return false;
    const saved = await this.repository.saveParse(documentId, read.parse, read.text, read.hash, tx);
    if (!saved) return false;
    let duplicateOf: string | null = null;
    if (doc.applyMode === 'fill') {
      const patch = fillEmptyFields(this.repository.fillTarget(doc), read.parse);
      // Dedupe rule 1: a contact that belongs to someone else stays off this profile and flags
      // it as a possible duplicate of that candidate instead.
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
    return true;
  }

  private async parse(text: string, entity: ParseEntity): Promise<StoredResumeParse> {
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
      entity,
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
}

function failed(status: 'failed' | 'rejected', message: string): ResumeRead {
  return { ok: false, status, message };
}
