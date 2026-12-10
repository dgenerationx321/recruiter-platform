import { Injectable, Logger } from '@nestjs/common';
import { EXPORT_LIMITS, exportFileName, type ExportParams, istToday } from '@recruit/contracts';
import { FileWriter } from '../../files';
import { candidateSheet, invoiceSheet, pipelineSheet } from '../domain/export-sheets';
import { ExportRepository } from '../infra/export-repository';
import { type SheetBuilder, XlsxWriter } from '../infra/xlsx-writer';

export type ExportOutcome = 'completed' | 'failed' | 'skipped' | 'missing';

const CHUNK = 200;
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const EXPORT_MESSAGES = {
  stopped: 'The export stopped unexpectedly. Try again in a few minutes.',
} as const;

/**
 * FR-PLT-07: builds the spreadsheet an export asked for, reporting progress per chunk, and
 * stores it as a file only its creator can download. What goes in was fixed by the API when
 * the export was asked for, so access is not decided again here.
 */
@Injectable()
export class RunExportUseCase {
  private readonly logger = new Logger(RunExportUseCase.name);

  constructor(
    private readonly repository: ExportRepository,
    private readonly xlsx: XlsxWriter,
    private readonly files: FileWriter,
  ) {}

  async execute(exportId: string): Promise<ExportOutcome> {
    const job = await this.repository.load(exportId);
    if (!job) return 'missing';
    if (job.status === 'completed' || job.status === 'failed') return 'skipped';
    const params = job.params as ExportParams;

    const built = await this.build(job.id, job.label, params);
    const bytes = await built.sheet.toBuffer();
    const name = exportFileName(job.label, istToday());
    const file = {
      orgId: job.orgId,
      folder: `exports/${job.id}`,
      bytes,
      originalName: name,
      ext: 'xlsx',
      mime: XLSX_MIME,
      // We wrote it from our own data; nothing to scan.
      scanStatus: 'skipped' as const,
      owner: { type: 'export_job', id: job.id },
      createdBy: job.createdBy,
    };
    const stored = await this.files.put(file);
    await this.repository.transaction(async (tx) => {
      await this.files.record(file, stored, tx);
      await this.repository.complete(job.id, stored.id, built.rows, tx);
    });
    this.logger.log({ exportId, rows: built.rows, bytes: bytes.length }, 'Export built');
    return 'completed';
  }

  async giveUp(exportId: string): Promise<void> {
    await this.repository.fail(exportId, EXPORT_MESSAGES.stopped);
  }

  private async build(
    id: string,
    label: string,
    params: ExportParams,
  ): Promise<{ sheet: SheetBuilder<never>; rows: number }> {
    switch (params.kind) {
      case 'candidates': {
        const ids = params.candidateIds.slice(0, EXPORT_LIMITS.maxRows);
        const sheet = this.xlsx.sheet(label, candidateSheet(params.includeContact));
        await this.repository.start(id, ids.length);
        let rows = 0;
        for (let i = 0; i < ids.length; i += CHUNK) {
          const chunk = await this.repository.candidates(ids.slice(i, i + CHUNK));
          sheet.add(chunk);
          rows += chunk.length;
          await this.repository.progress(id, Math.min(ids.length, i + CHUNK));
        }
        return { sheet, rows };
      }
      case 'pipeline': {
        const total = Math.min(await this.repository.pipelineCount(params), EXPORT_LIMITS.maxRows);
        const sheet = this.xlsx.sheet(
          label,
          pipelineSheet(params.includeContact, await this.repository.stageNames(params.jobId)),
        );
        await this.repository.start(id, total);
        let rows = 0;
        let after: string | null = null;
        while (rows < total) {
          const page = await this.repository.pipeline(
            params.jobId,
            after,
            Math.min(CHUNK, total - rows),
          );
          if (page.length === 0) break;
          sheet.add(page.map((p) => p.row));
          rows += page.length;
          after = page[page.length - 1]?.id ?? null;
          await this.repository.progress(id, rows);
        }
        return { sheet, rows };
      }
      case 'invoices': {
        const total = Math.min(await this.repository.invoiceCount(params), EXPORT_LIMITS.maxRows);
        const sheet = this.xlsx.sheet(label, invoiceSheet());
        await this.repository.start(id, total);
        const rows = await this.repository.invoices(params, total);
        sheet.add(rows);
        await this.repository.progress(id, rows.length);
        return { sheet, rows: rows.length };
      }
    }
  }
}
