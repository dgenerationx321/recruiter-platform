import { Injectable } from '@nestjs/common';
import { type ImportJobItem, newId } from '@recruit/contracts';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { FileStore, type IncomingFile } from '../../files';
import { ImportsRepository } from '../infra/imports.repository';
import { CandidateAccess } from './candidate-access.service';
import { ImportViews } from './import-views.service';

/**
 * FR-REC-07 bulk import: stores the uploaded zip or sheet and queues it. The worker scans it,
 * adds the candidates and reports each row; the workspace polls the job for progress.
 */
@Injectable()
export class StartImportUseCase {
  constructor(
    private readonly repository: ImportsRepository,
    private readonly access: CandidateAccess,
    private readonly files: FileStore,
    private readonly views: ImportViews,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(file: IncomingFile | undefined): Promise<ImportJobItem> {
    const actor = this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const uploaded = await this.files.uploadImport(file, orgId);
    const id = newId();

    const row = await this.repository.transaction(async (tx) => {
      await this.files.record(uploaded, { type: 'import_job', id }, tx);
      const job = await this.repository.create(
        { id, orgId, kind: uploaded.kind, fileId: uploaded.id, createdBy: actor.userId },
        tx,
      );
      await this.audit.record(
        {
          action: 'candidates.import.started',
          entityType: 'import_job',
          entityId: id,
          orgId,
          after: { kind: uploaded.kind, fileName: uploaded.originalName, size: uploaded.size },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'import.requested',
        aggregateType: 'import_job',
        aggregateId: id,
        payload: { v: 1, importId: id },
      });
      return job;
    });
    return this.views.job(row);
  }
}
