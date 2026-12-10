import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { FilesModule } from '../files';
import { MyExportsController } from './api/my-exports.controller';
import { ExportJobs } from './application/export-jobs.service';
import { MyExportsUseCase } from './application/my-exports.usecase';
import { ExportsRepository } from './infra/exports.repository';

/**
 * FR-PLT-07: spreadsheet exports. Modules that own the data start them through `ExportJobs`;
 * the worker builds the file; people follow and download their own here.
 */
@Module({
  imports: [ActivityAuditModule, FilesModule],
  controllers: [MyExportsController],
  providers: [ExportsRepository, ExportJobs, MyExportsUseCase],
  exports: [ExportJobs],
})
export class ExportsModule {}
