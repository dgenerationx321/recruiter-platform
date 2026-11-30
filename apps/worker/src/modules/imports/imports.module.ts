import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { DEFAULT_JOB_OPTIONS } from '../../queues/queue.module';
import { FilesModule } from '../files';
import { ResumesModule } from '../resumes';
import { ImportsProcessor } from './api/imports.processor';
import { RunImportUseCase } from './application/run-import.usecase';
import { ImportRepository } from './infra/import-repository';
import { SheetReader } from './infra/sheet-reader';

/** Bulk candidate import (FR-REC-07): zips of resumes and the Excel template. */
@Module({
  imports: [
    BullModule.registerQueue({
      name: QUEUES.importsExports,
      defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 2 },
    }),
    FilesModule,
    ResumesModule,
  ],
  providers: [ImportRepository, SheetReader, RunImportUseCase, ImportsProcessor],
})
export class ImportsModule {}
