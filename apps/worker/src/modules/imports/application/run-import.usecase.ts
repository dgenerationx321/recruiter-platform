import { Injectable, Logger } from '@nestjs/common';
import { type ImportKind, importRowProblem, ImportRowSchema, newId } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { detectResumeType, safeFileName } from '@recruit/server-core';
import { OutboxWriter } from '../../../infra/infra.module';
import { FileScanner, FileWriter } from '../../files';
import { CandidateProfiles, ResumeIntake } from '../../resumes';
import { type SheetRow, sheetRows } from '../domain/sheet-rows';
import { ImportFileError, readZipEntries, type ZipEntry } from '../domain/zip-entries';
import { ImportRepository, type RowResult } from '../infra/import-repository';
import { SheetReader } from '../infra/sheet-reader';

type ImportJob = NonNullable<Awaited<ReturnType<ImportRepository['load']>>>;

export type ImportOutcome = 'completed' | 'failed' | 'skipped' | 'missing';

export const IMPORT_MESSAGES = {
  missing: 'The uploaded file could not be found. Upload it again.',
  infected: 'The file failed the virus check and was blocked.',
  noContact: 'No email or phone number was found in this resume',
  duplicate: 'Already in the database (same email or phone)',
  stopped: 'The import stopped unexpectedly. Rows listed here are done; upload the rest again.',
} as const;

const RESUME_PARALLELISM = 4;

/** Runs `fn` over the items, at most `size` at a time. */
async function inPool<T>(items: T[], size: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, lane));
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * FR-REC-07 bulk import: reads a zip of resumes or the Excel template and adds one candidate
 * per resume or row. Rows whose email or phone is already on file are reported as duplicates
 * and left alone. Every row's result is written as it finishes, so a retry carries on where
 * the last attempt stopped.
 */
@Injectable()
export class RunImportUseCase {
  private readonly logger = new Logger(RunImportUseCase.name);

  constructor(
    private readonly repository: ImportRepository,
    private readonly scanner: FileScanner,
    private readonly files: FileWriter,
    private readonly sheets: SheetReader,
    private readonly intake: ResumeIntake,
    private readonly profiles: CandidateProfiles,
    private readonly outbox: OutboxWriter,
  ) {}

  async execute(importId: string): Promise<ImportOutcome> {
    const job = await this.repository.load(importId);
    if (!job) return 'missing';
    if (!(await this.repository.start(importId))) return 'skipped';

    const file = await this.scanner.fetchScanned(job.fileId);
    if (!file) return this.failWith(importId, IMPORT_MESSAGES.missing);
    if (file.status === 'infected') return this.failWith(importId, IMPORT_MESSAGES.infected);

    try {
      if ((job.kind as ImportKind) === 'resumes') {
        const entries = readZipEntries(file.bytes);
        await this.repository.setTotal(importId, entries.length);
        const done = await this.repository.finishedRows(importId);
        const todo = entries
          .map((entry, index) => ({ entry, rowNo: index + 1 }))
          .filter(({ rowNo }) => !done.has(rowNo));
        // A few resumes at a time: parsing waits on the AI, not on this process.
        // The zip's own scan covered what is inside it.
        const scan = file.status === 'clean' ? 'clean' : 'skipped';
        await inPool(todo, RESUME_PARALLELISM, ({ entry, rowNo }) =>
          this.importResume(job, rowNo, entry, scan),
        );
      } else {
        const rows = sheetRows(await this.sheets.read(file.bytes));
        await this.repository.setTotal(importId, rows.length);
        const done = await this.repository.finishedRows(importId);
        for (const row of rows) {
          if (done.has(row.rowNo)) continue;
          await this.importRow(job, row);
        }
      }
    } catch (error) {
      if (error instanceof ImportFileError) return this.failWith(importId, error.message);
      throw error;
    }
    await this.repository.finish(importId);
    return 'completed';
  }

  /** After the last retry: the import shows as failed, keeping the rows already done. */
  async giveUp(importId: string): Promise<void> {
    await this.repository.fail(importId, IMPORT_MESSAGES.stopped);
  }

  private async importResume(
    job: ImportJob,
    rowNo: number,
    entry: ZipEntry,
    scanStatus: 'clean' | 'skipped',
  ): Promise<void> {
    const label = entry.name;
    const record = (result: Omit<RowResult, 'rowNo' | 'label'>) =>
      this.repository.recordRow(job.id, { rowNo, label, ...result });

    const type = entry.bytes ? detectResumeType(entry.bytes, entry.name) : null;
    if (!entry.bytes || !type) {
      return record({
        outcome: 'skipped',
        message: entry.skipReason ?? 'Not a PDF, DOCX or DOC file',
      });
    }
    const read = await this.intake.readBytes(entry.bytes, type.mime, {
      type: 'import_job',
      id: job.id,
    });
    if (!read.ok) return record({ outcome: 'failed', message: read.message });

    const { fullName, email, phone } = read.parse.resume;
    if (!email && !phone) return record({ outcome: 'failed', message: IMPORT_MESSAGES.noContact });
    const holder = await this.repository.contactHolder(job.orgId, { email, phone });
    if (holder) {
      return record({
        outcome: 'duplicate',
        candidateId: holder,
        message: IMPORT_MESSAGES.duplicate,
      });
    }

    const candidateId = newId();
    const documentId = newId();
    const newFile = {
      orgId: job.orgId,
      folder: `resumes/${candidateId}`,
      bytes: entry.bytes,
      originalName: safeFileName(entry.name, type.ext),
      ext: type.ext,
      mime: type.mime,
      scanStatus,
      owner: { type: 'candidate_document', id: documentId },
      createdBy: job.createdBy,
    };
    const stored = await this.files.put(newFile);
    try {
      await this.repository.transaction(async (tx) => {
        await this.repository.createCandidate(
          {
            id: candidateId,
            orgId: job.orgId,
            source: 'import',
            fullName,
            email,
            phone,
            createdBy: job.createdBy,
            updatedBy: job.createdBy,
          },
          tx,
        );
        await this.files.record(newFile, stored, tx);
        await this.repository.addResume(
          { id: documentId, candidateId, fileId: stored.id, uploadedBy: job.createdBy },
          tx,
        );
        await this.intake.apply(documentId, read, tx);
        await this.announce(candidateId, tx);
        await this.repository.recordRow(
          job.id,
          { rowNo, label: fullName ?? label, outcome: 'created', candidateId },
          tx,
        );
      });
    } catch (error) {
      // Another row of this import (or someone else) added the same person a moment ago.
      if (!isUniqueViolation(error)) throw error;
      const again = await this.repository.contactHolder(job.orgId, { email, phone });
      await record({
        outcome: 'duplicate',
        candidateId: again,
        message: IMPORT_MESSAGES.duplicate,
      });
    }
  }

  private async importRow(job: ImportJob, row: SheetRow): Promise<void> {
    const name = typeof row.values.fullName === 'string' ? row.values.fullName.trim() : '';
    const label = name || `Row ${row.rowNo}`;
    const record = (result: Omit<RowResult, 'rowNo' | 'label'>) =>
      this.repository.recordRow(job.id, { rowNo: row.rowNo, label, ...result });

    const parsed = ImportRowSchema.safeParse(row.values);
    if (!parsed.success) {
      return record({ outcome: 'failed', message: importRowProblem(parsed.error) });
    }
    const r = parsed.data;
    const holder = await this.repository.contactHolder(job.orgId, r);
    if (holder) {
      return record({
        outcome: 'duplicate',
        candidateId: holder,
        message: IMPORT_MESSAGES.duplicate,
      });
    }

    const vocab = await this.profiles.vocabularies();
    const skillIds: string[] = [];
    const unknownSkills: string[] = [];
    for (const skill of r.skills) {
      const id = vocab.skills.match(skill);
      if (id && !skillIds.includes(id)) skillIds.push(id);
      else if (!id) unknownSkills.push(skill);
    }
    const cityId = r.currentCity ? vocab.cities.match(r.currentCity) : null;
    const notes = [
      ...(unknownSkills.length > 0
        ? [`Skills not in the skills list: ${unknownSkills.slice(0, 5).join(', ')}`]
        : []),
      ...(r.currentCity && !cityId ? [`City not in the locations list: ${r.currentCity}`] : []),
    ];

    const candidateId = newId();
    try {
      await this.repository.transaction(async (tx) => {
        await this.repository.createCandidate(
          {
            id: candidateId,
            orgId: job.orgId,
            source: 'import',
            fullName: r.fullName,
            email: r.email,
            phone: r.phone,
            headline: r.headline,
            currentTitle: r.currentTitle,
            currentCompany: r.currentCompany,
            totalExpMonths: r.totalExpMonths,
            currentCtcPaise: r.currentCtcPaise === null ? null : BigInt(r.currentCtcPaise),
            expectedCtcPaise: r.expectedCtcPaise === null ? null : BigInt(r.expectedCtcPaise),
            noticeDays: r.noticeDays,
            currentLocationId: cityId ? BigInt(cityId) : null,
            createdBy: job.createdBy,
            updatedBy: job.createdBy,
          },
          tx,
        );
        if (skillIds.length > 0) await this.repository.addSkills(candidateId, skillIds, tx);
        await this.profiles.refreshDerived(candidateId, tx);
        await this.announce(candidateId, tx);
        await this.repository.recordRow(
          job.id,
          {
            rowNo: row.rowNo,
            label,
            outcome: 'created',
            candidateId,
            message: notes.length > 0 ? notes.join('. ') : null,
          },
          tx,
        );
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const again = await this.repository.contactHolder(job.orgId, r);
      await record({
        outcome: 'duplicate',
        candidateId: again,
        message: IMPORT_MESSAGES.duplicate,
      });
    }
  }

  private announce(candidateId: string, tx: Prisma.TransactionClient) {
    return this.outbox.enqueue(tx, {
      type: 'candidate.created',
      aggregateType: 'candidate',
      aggregateId: candidateId,
      payload: { v: 1, candidateId },
    });
  }

  private async failWith(importId: string, message: string): Promise<ImportOutcome> {
    this.logger.warn({ importId, reason: message }, 'Import failed');
    await this.repository.fail(importId, message);
    return 'failed';
  }
}
