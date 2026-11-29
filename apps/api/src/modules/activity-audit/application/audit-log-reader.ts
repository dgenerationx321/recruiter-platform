import { Injectable } from '@nestjs/common';
import type { AuditFilter } from '../domain/audit-filter';
import { AuditLogRepository } from '../infra/audit-log.repository';

export interface AuditRow {
  id: bigint;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  actorType: string;
  orgId: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  before: unknown;
  after: unknown;
}

/** Read access to the audit trail for the viewer (FR-ADM-10); the trail itself stays append-only. */
@Injectable()
export class AuditLogReader {
  constructor(private readonly repository: AuditLogRepository) {}

  async page(filter: AuditFilter, limit: number): Promise<{ rows: AuditRow[]; hasMore: boolean }> {
    if (filter.actorIds?.length === 0) return { rows: [], hasMore: false };
    const rows = await this.repository.list(filter, limit);
    return { rows: rows.slice(0, limit), hasMore: rows.length > limit };
  }
}
