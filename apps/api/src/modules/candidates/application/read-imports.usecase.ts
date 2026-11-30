import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type ImportJobItem,
  type ImportRowItem,
  type ListImportRowsQuery,
  type ListImportsQuery,
  type Page,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { ImportsRepository } from '../infra/imports.repository';
import { CandidateAccess } from './candidate-access.service';
import { ImportViews } from './import-views.service';

/** The import history, one import's progress, and its row-by-row report. */
@Injectable()
export class ReadImportsUseCase {
  constructor(
    private readonly repository: ImportsRepository,
    private readonly access: CandidateAccess,
    private readonly views: ImportViews,
  ) {}

  async list(query: ListImportsQuery): Promise<Page<ImportJobItem>> {
    this.access.actor('internal');
    const rows = await this.repository.list(await this.access.tenantId(), query);
    const page = rows.slice(0, query.limit);
    return {
      items: await this.views.jobs(page),
      nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null,
    };
  }

  async get(id: string): Promise<ImportJobItem> {
    return this.views.job(await this.load(id));
  }

  /** `nextCursor` is the last row number, for `after`. */
  async rows(id: string, query: ListImportRowsQuery): Promise<Page<ImportRowItem>> {
    const job = await this.load(id);
    const rows = await this.repository.rows(job.id, query);
    const page = rows.slice(0, query.limit);
    return {
      items: await this.views.rows(page),
      nextCursor: rows.length > query.limit ? String(page.at(-1)?.rowNo ?? '') : null,
    };
  }

  private async load(id: string) {
    this.access.actor('internal');
    const job = await this.repository.find(id, await this.access.tenantId());
    if (!job) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'Import not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    return job;
  }
}
