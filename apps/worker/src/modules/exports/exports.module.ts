import { Module } from '@nestjs/common';
import { FilesModule } from '../files';
import { RunExportUseCase } from './application/run-export.usecase';
import { ExportRepository } from './infra/export-repository';
import { XlsxWriter } from './infra/xlsx-writer';

/** FR-PLT-07: builds spreadsheet exports. Jobs arrive on the imports-exports queue. */
@Module({
  imports: [FilesModule],
  providers: [ExportRepository, XlsxWriter, RunExportUseCase],
  exports: [RunExportUseCase],
})
export class ExportsModule {}
