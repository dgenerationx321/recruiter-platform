import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { DEFAULT_JOB_OPTIONS } from '../../queues/queue.module';
import { ExportsModule } from '../exports';
import { FilesModule } from '../files';
import { ResumesModule } from '../resumes';
import { ImportsProcessor } from './api/imports.processor';
import { EraseCandidateUseCase } from './application/erase-candidate.usecase';
import { RunImportUseCase } from './application/run-import.usecase';
import { ImportRepository } from './infra/import-repository';
import { SheetReader } from './infra/sheet-reader';

/**
 * The imports-exports queue: bulk candidate import (FR-REC-07), spreadsheet exports
 * (FR-PLT-07) and the follow-up to a DPDP erasure (FR-ADM-13).
 */
@Module({
  imports: [
    BullModule.registerQueue({
      name: QUEUES.importsExports,
      defaultJobOptions: { ...DEFAULT_JOB_OPTIONS, attempts: 2 },
    }),
    FilesModule,
    ResumesModule,
    ExportsModule,
  ],
  providers: [
    ImportRepository,
    SheetReader,
    RunImportUseCase,
    EraseCandidateUseCase,
    ImportsProcessor,
  ],
})
export class ImportsModule {}
