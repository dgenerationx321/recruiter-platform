import { Injectable } from '@nestjs/common';
import {
  EXPORT_LIMITS,
  type ExportJobItem,
  type ExportKind,
  type ExportParams,
  type ExportStatus,
  newId,
} from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { type ExportJobRecord, ExportsRepository } from '../infra/exports.repository';

/**
 * FR-PLT-07: starts a spreadsheet export. The module that owns the data checks access and fixes
 * exactly what goes in (`params`) before calling this; the worker only builds the file.
 */
@Injectable()
export class ExportJobs {
  constructor(
    private readonly repository: ExportsRepository,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async start(input: {
    orgId: string;
    label: string;
    params: ExportParams;
    /** Rows known up front (e.g. picked candidates); null when the worker counts them. */
    totalRows: number | null;
    /** For the audit log: the filters or ids that decided what was exported. */
    audit: Record<string, unknown>;
  }): Promise<ExportJobItem> {
    const actor = RequestContext.requireActor();
    const id = newId();
    const row = await this.repository.transaction(async (tx) => {
      const job = await this.repository.create(
        {
          id,
          orgId: input.orgId,
          kind: input.params.kind,
          label: input.label.slice(0, 200),
          params: input.params,
          totalRows: input.totalRows,
          createdBy: actor.userId,
        },
        tx,
      );
      // Taking data out of the system in bulk is a sensitive action (NFR Audit).
      await this.audit.record(
        {
          action: `exports.${input.params.kind}.requested`,
          entityType: 'export_job',
          entityId: id,
          orgId: input.orgId,
          after: { label: input.label, rows: input.totalRows, ...input.audit },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'export.requested',
        aggregateType: 'export_job',
        aggregateId: id,
        payload: { v: 1, exportId: id },
      });
      return job;
    });
    return toItem(row);
  }
}

export function toItem(row: ExportJobRecord, now = new Date()): ExportJobItem {
  const expiresAt = row.finishedAt
    ? new Date(row.finishedAt.getTime() + EXPORT_LIMITS.ttlDays * 86_400_000)
    : null;
  return {
    id: row.id,
    kind: row.kind as ExportKind,
    label: row.label,
    status: row.status as ExportStatus,
    totalRows: row.totalRows,
    processedRows: row.processedRows,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
    expiresAt: row.status === 'completed' && expiresAt ? expiresAt.toISOString() : null,
    downloadable:
      row.status === 'completed' && row.fileId !== null && expiresAt !== null && expiresAt > now,
  };
}
