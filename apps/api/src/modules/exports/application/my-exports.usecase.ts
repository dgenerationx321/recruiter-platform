import { HttpStatus, Injectable } from '@nestjs/common';
import { EXPORT_LIMITS, type ExportJobItem, type FileDownload } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { FileStore } from '../../files';
import { ExportsRepository } from '../infra/exports.repository';
import { toItem } from './export-jobs.service';

/** Your own exports: the list, one job's progress, and the download link. */
@Injectable()
export class MyExportsUseCase {
  constructor(
    private readonly repository: ExportsRepository,
    private readonly files: FileStore,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<ExportJobItem[]> {
    const actor = RequestContext.requireActor();
    const rows = await this.repository.listOwn(actor.userId, EXPORT_LIMITS.recent);
    return rows.map((r) => toItem(r));
  }

  async get(id: string): Promise<ExportJobItem> {
    return toItem(await this.load(id));
  }

  async download(id: string): Promise<FileDownload> {
    const row = await this.load(id);
    const item = toItem(row);
    if (!item.downloadable || !row.fileId) {
      throw new AppError(
        'EXPORT_NOT_READY',
        item.status === 'completed'
          ? 'This file has expired. Export the list again.'
          : 'This file is not ready yet.',
        { status: HttpStatus.CONFLICT },
      );
    }
    const link = await this.files.downloadLink(row.fileId, row.orgId);
    await this.audit.record({
      action: 'exports.file.downloaded',
      entityType: 'export_job',
      entityId: row.id,
      orgId: row.orgId,
    });
    return link;
  }

  private async load(id: string) {
    const actor = RequestContext.requireActor();
    const row = await this.repository.findOwn(id, actor.userId);
    if (!row) {
      throw new AppError('EXPORT_NOT_FOUND', 'Export not found', { status: HttpStatus.NOT_FOUND });
    }
    return row;
  }
}
