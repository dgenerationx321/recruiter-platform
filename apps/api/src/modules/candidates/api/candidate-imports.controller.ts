import {
  Controller,
  Get,
  Header,
  Param,
  Post,
  Query,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  IMPORT_LIMITS,
  type ImportJobItem,
  type ImportRowItem,
  type ListImportRowsQuery,
  ListImportRowsQuerySchema,
  type ListImportsQuery,
  ListImportsQuerySchema,
  type Page,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { ReadImportsUseCase } from '../application/read-imports.usecase';
import { StartImportUseCase } from '../application/start-import.usecase';
import { buildImportTemplate } from '../infra/import-template';

const id = new ZodPipe(UlidSchema);

/**
 * Multipart upload in the `file` field, held in memory up to the zip limit. FileStore checks
 * the real type and the per-type limit (a sheet is allowed less than a zip).
 */
const ImportUpload = FileInterceptor('file', {
  limits: { fileSize: IMPORT_LIMITS.zipBytes, files: 1, fields: 5 },
});

/** Bulk import of candidates (FR-REC-07): a zip of resumes or the Excel template. */
@Controller('internal/candidate-imports')
export class CandidateImportsController {
  constructor(
    private readonly startImport: StartImportUseCase,
    private readonly readImports: ReadImportsUseCase,
  ) {}

  /** 202-style: the import runs in the worker; poll GET /:id for progress. */
  @Post()
  @RequirePermission('candidates.candidate.import')
  @UseInterceptors(ImportUpload)
  start(@UploadedFile() file: IncomingFile | undefined): Promise<ImportJobItem> {
    return this.startImport.execute(file);
  }

  @Get()
  @RequirePermission('candidates.candidate.import')
  list(
    @Query(new ZodPipe(ListImportsQuerySchema)) query: ListImportsQuery,
  ): Promise<Page<ImportJobItem>> {
    return this.readImports.list(query);
  }

  @Get('template')
  @RequirePermission('candidates.candidate.import')
  @Header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  @Header('Content-Disposition', 'attachment; filename="candidate-import-template.xlsx"')
  async template(): Promise<StreamableFile> {
    return new StreamableFile(await buildImportTemplate());
  }

  @Get(':id')
  @RequirePermission('candidates.candidate.import')
  get(@Param('id', id) importId: string): Promise<ImportJobItem> {
    return this.readImports.get(importId);
  }

  @Get(':id/rows')
  @RequirePermission('candidates.candidate.import')
  rows(
    @Param('id', id) importId: string,
    @Query(new ZodPipe(ListImportRowsQuerySchema)) query: ListImportRowsQuery,
  ): Promise<Page<ImportRowItem>> {
    return this.readImports.rows(importId, query);
  }
}
