import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';
import { actionMatch, type AuditFilter, istDayRange } from '../domain/audit-filter';

/** Read side of audit_logs. Newest first by id, which grows with created_at. */
@Injectable()
export class AuditLogRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Fetches limit + 1 rows so the caller can tell whether another page exists. */
  list(filter: AuditFilter, limit: number) {
    const createdAt = istDayRange(filter.from, filter.to);
    const where: Prisma.AuditLogWhereInput = {
      AND: [
        filter.module ? { action: { startsWith: `${filter.module}.` } } : {},
        filter.action ? actionMatch(filter.action) : {},
      ],
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
      ...(filter.actorType ? { actorType: filter.actorType } : {}),
      ...(filter.actorIds ? { actorId: { in: filter.actorIds } } : {}),
      ...(createdAt.gte || createdAt.lt ? { createdAt } : {}),
      ...(filter.beforeId ? { id: { lt: filter.beforeId } } : {}),
    };
    return this.prisma.client.auditLog.findMany({
      where,
      orderBy: { id: 'desc' },
      take: limit + 1,
    });
  }
}
