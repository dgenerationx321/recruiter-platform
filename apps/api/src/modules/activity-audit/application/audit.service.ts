import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { PrismaService } from '../../../infra/prisma.service';

export interface AuditEntry {
  /** dotted verb, e.g. auth.login.succeeded */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** Defaults to the signed-in actor; pass explicitly for pre-login events. */
  actorId?: string | null;
  actorType?: 'user' | 'system' | 'anonymous';
  orgId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

/**
 * Append-only security log (NFR Audit). Pass the transaction client so the audit row commits or
 * rolls back with the change it describes. Never put secrets in before/after.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, db: DbClient = this.prisma.client): Promise<void> {
    const context = RequestContext.current();
    const actor = context?.actor;
    const actorId = entry.actorId !== undefined ? entry.actorId : (actor?.userId ?? null);
    await db.auditLog.create({
      data: {
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        actorId,
        actorType: entry.actorType ?? (actorId ? 'user' : 'anonymous'),
        orgId: entry.orgId !== undefined ? entry.orgId : (actor?.orgId ?? null),
        ...(entry.before !== undefined ? { before: entry.before } : {}),
        ...(entry.after !== undefined ? { after: entry.after } : {}),
        ip: context?.ip ?? null,
        userAgent: context?.userAgent ?? null,
        requestId: context?.requestId ?? null,
      },
    });
  }
}
