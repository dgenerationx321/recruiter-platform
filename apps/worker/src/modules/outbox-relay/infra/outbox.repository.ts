import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';

export interface OutboxRow {
  id: bigint;
  eventType: string;
  aggregateType: string;
  aggregateId: string;
  payload: unknown;
  attempts: number;
}

interface RawRow {
  id: bigint;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload: unknown;
  attempts: number;
}

@Injectable()
export class OutboxRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Runs `handle` on a batch of due events inside one transaction. Rows are locked with
   * SKIP LOCKED, so several worker instances never take the same event.
   */
  async withDueBatch(
    limit: number,
    handle: (rows: OutboxRow[], tx: Prisma.TransactionClient) => Promise<void>,
  ): Promise<number> {
    return this.prisma.client.$transaction(
      async (tx) => {
        const raw = await tx.$queryRaw<RawRow[]>`
          SELECT id, event_type, aggregate_type, aggregate_id, payload, attempts
          FROM outbox_events
          WHERE published_at IS NULL AND available_at <= NOW(3)
          ORDER BY id
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED`;
        const rows = raw.map((r) => ({
          id: BigInt(r.id),
          eventType: r.event_type,
          aggregateType: r.aggregate_type,
          aggregateId: r.aggregate_id,
          payload: typeof r.payload === 'string' ? (JSON.parse(r.payload) as unknown) : r.payload,
          attempts: Number(r.attempts),
        }));
        if (rows.length > 0) await handle(rows, tx);
        return rows.length;
      },
      { timeout: 30_000 },
    );
  }

  async markPublished(ids: bigint[], tx: Prisma.TransactionClient): Promise<void> {
    if (ids.length === 0) return;
    await tx.outboxEvent.updateMany({
      where: { id: { in: ids } },
      data: { publishedAt: new Date() },
    });
  }

  /** Schedules a retry with exponential backoff (capped at 10 minutes). */
  async markFailed(row: OutboxRow, error: string, tx: Prisma.TransactionClient): Promise<void> {
    const delayMs = Math.min(2 ** row.attempts * 1_000, 10 * 60_000);
    await tx.outboxEvent.update({
      where: { id: row.id },
      data: {
        attempts: { increment: 1 },
        lastError: error.slice(0, 2_000),
        availableAt: new Date(Date.now() + delayMs),
      },
    });
  }
}
