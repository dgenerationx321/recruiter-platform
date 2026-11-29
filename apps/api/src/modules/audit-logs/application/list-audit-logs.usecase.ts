import { Injectable } from '@nestjs/common';
import type {
  AuditActorType,
  AuditLogItem,
  ListAuditLogsQuery,
  Page,
  PersonRef,
} from '@recruit/contracts';
import { AuditLogReader, type AuditRow } from '../../activity-audit';
import { UserDirectory } from '../../auth';

/**
 * FR-ADM-10: browse the audit trail with filters, newest first. Actors are resolved to names
 * here because audit rows only keep ids; accounts deleted since still show their id.
 */
@Injectable()
export class ListAuditLogsUseCase {
  constructor(
    private readonly reader: AuditLogReader,
    private readonly directory: UserDirectory,
  ) {}

  async execute(query: ListAuditLogsQuery): Promise<Page<AuditLogItem>> {
    const actorIds = query.actorEmail
      ? await this.directory.idsByEmail(query.actorEmail)
      : undefined;
    const { rows, hasMore } = await this.reader.page(
      {
        module: query.module,
        action: query.action,
        entityType: query.entityType,
        entityId: query.entityId,
        actorType: query.actorType,
        actorIds,
        from: query.from,
        to: query.to,
        beforeId: query.cursor ? BigInt(query.cursor) : undefined,
      },
      query.limit,
    );
    const people = await this.directory.findMany(
      rows.flatMap((row) => (row.actorId ? [row.actorId] : [])),
    );
    return {
      items: rows.map((row) => toItem(row, people)),
      nextCursor: hasMore ? (rows.at(-1)?.id.toString() ?? null) : null,
    };
  }
}

function toItem(row: AuditRow, people: Map<string, PersonRef>): AuditLogItem {
  const person = row.actorId ? people.get(row.actorId) : undefined;
  return {
    id: row.id.toString(),
    createdAt: row.createdAt.toISOString(),
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    actorType: row.actorType as AuditActorType,
    actor: row.actorId
      ? { id: row.actorId, fullName: person?.fullName ?? null, email: person?.email ?? null }
      : null,
    orgId: row.orgId,
    ip: row.ip,
    userAgent: row.userAgent,
    requestId: row.requestId,
    before: row.before ?? null,
    after: row.after ?? null,
  };
}
