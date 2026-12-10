import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { type OutboxJobData, QUEUES } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import type { Job } from 'bullmq';
import { type ExportOutcome, RunExportUseCase } from '../../exports';
import { FileScanner } from '../../files';
import { EraseCandidateUseCase, type EraseOutcome } from '../application/erase-candidate.usecase';
import { type ImportOutcome, RunImportUseCase } from '../application/run-import.usecase';

/**
 * Consumer for the imports-exports queue (docs/lld-api.md §11.6: concurrency 2, 2 tries). A
 * retry carries on after the rows the failed attempt finished; after the last try the import
 * is marked failed.
 */
@Processor(QUEUES.importsExports, { concurrency: 2 })
export class ImportsProcessor extends WorkerHost {
  private readonly logger = new Logger(ImportsProcessor.name);

  constructor(
    private readonly runImport: RunImportUseCase,
    private readonly eraseCandidate: EraseCandidateUseCase,
    private readonly runExport: RunExportUseCase,
    private readonly scanner: FileScanner,
  ) {
    super();
  }

  async process(
    job: Job<
      | OutboxJobData<'import.requested'>
      | OutboxJobData<'candidate.erased'>
      | OutboxJobData<'export.requested'>
      | OutboxJobData<'file.uploaded'>
    >,
  ): Promise<ImportOutcome | EraseOutcome | ExportOutcome | 'scanned' | 'missing'> {
    const requestId = job.data.requestId ?? `job-${job.id ?? 'unknown'}`;
    return RequestContext.run({ requestId }, async () => {
      if (job.data.eventType === 'candidate.erased') {
        const { candidateId } = job.data.payload;
        const outcome = await this.eraseCandidate.execute(candidateId);
        this.logger.log({ requestId, candidateId, outcome }, 'Erasure follow-up done');
        return outcome;
      }
      if (job.data.eventType === 'file.uploaded') {
        // Scans and stores the verdict; a clamd error throws, so the job retries.
        const scanned = await this.scanner.fetchScanned(job.data.payload.fileId);
        return scanned ? 'scanned' : 'missing';
      }
      if (job.data.eventType === 'export.requested') {
        const { exportId } = job.data.payload;
        try {
          const outcome = await this.runExport.execute(exportId);
          this.logger.log({ requestId, exportId, outcome }, 'Export processed');
          return outcome;
        } catch (error) {
          if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
            this.logger.error({ requestId, exportId, err: error }, 'Export gave up');
            await this.runExport.giveUp(exportId);
            return 'failed';
          }
          throw error;
        }
      }
      if (job.data.eventType !== 'import.requested') {
        throw new Error(`No handler for ${String((job.data as { eventType: string }).eventType)}`);
      }
      const { importId } = job.data.payload;
      try {
        const outcome = await this.runImport.execute(importId);
        this.logger.log({ requestId, importId, outcome }, 'Import processed');
        return outcome;
      } catch (error) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) {
          this.logger.error({ requestId, importId, err: error }, 'Import gave up');
          await this.runImport.giveUp(importId);
          return 'failed';
        }
        throw error;
      }
    });
  }
}
