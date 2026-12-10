import { Injectable } from '@nestjs/common';
import type { DbClient } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** Read-only queries for the executive dashboard (ADR 0021: reports read, never write). */
@Injectable()
export class ExecutiveRepository {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): DbClient {
    return this.prisma.client;
  }

  /** Hires (joined, including those who later left) on or after `fromDay`. */
  hires(
    orgId: string,
    fromDay: string,
  ): Promise<Array<{ joinedOn: Date | null; clientOrgId: string }>> {
    return this.db.joining.findMany({
      where: { orgId, status: { in: ['joined', 'exited'] }, joinedOn: { gte: day(fromDay) } },
      select: { joinedOn: true, clientOrgId: true },
    });
  }

  async openJobs(orgId: string): Promise<{ jobs: number; positions: number; clients: number }> {
    const rows = await this.db.job.findMany({
      where: { orgId, status: { in: ['live', 'on_hold'] }, deletedAt: null },
      select: { openings: true, clientOrgId: true },
    });
    return {
      jobs: rows.length,
      positions: rows.reduce((n, r) => n + r.openings, 0),
      clients: new Set(rows.map((r) => r.clientOrgId)).size,
    };
  }

  async closedJobs(orgId: string, since: Date): Promise<{ filled: number; cancelled: number }> {
    const rows = await this.db.job.groupBy({
      by: ['status'],
      where: { orgId, status: { in: ['filled', 'cancelled'] }, closedAt: { gte: since } },
      _count: { _all: true },
    });
    const n = (s: string) => rows.find((r) => r.status === s)?._count._all ?? 0;
    return { filled: n('filled'), cancelled: n('cancelled') };
  }

  /** Issued invoices (money) on or after `fromDay`, by issue date. */
  invoices(
    orgId: string,
    fromDay: string,
  ): Promise<Array<{ issueDate: Date | null; clientOrgId: string; totalPaise: bigint }>> {
    return this.db.invoice.findMany({
      where: {
        orgId,
        status: { in: ['issued', 'partially_paid', 'paid'] },
        issueDate: { gte: day(fromDay) },
      },
      select: { issueDate: true, clientOrgId: true, totalPaise: true },
    });
  }

  payments(
    orgId: string,
    fromDay: string,
  ): Promise<Array<{ receivedOn: Date; amountPaise: bigint }>> {
    return this.db.payment.findMany({
      where: { orgId, receivedOn: { gte: day(fromDay) } },
      select: { receivedOn: true, amountPaise: true },
    });
  }

  async outstanding(orgId: string): Promise<number> {
    const rows = await this.db.invoice.findMany({
      where: { orgId, status: { in: ['issued', 'partially_paid'] } },
      select: { totalPaise: true, paidPaise: true, creditedPaise: true },
    });
    return rows.reduce(
      (n, r) =>
        n + Math.max(0, Number(r.totalPaise) - Number(r.paidPaise) - Number(r.creditedPaise)),
      0,
    );
  }

  /** Accepted offers whose candidate has not joined yet (or been marked a no-show). */
  pendingOffers(orgId: string): Promise<Array<{ clientOrgId: string; offeredCtcPaise: bigint }>> {
    return this.db.offer.findMany({
      where: { orgId, status: 'accepted', joining: null },
      select: { clientOrgId: true, offeredCtcPaise: true },
    });
  }

  async aiThisMonth(since: Date): Promise<{ runs: number; costMicroUsd: number }> {
    const agg = await this.db.aiRun.aggregate({
      where: { createdAt: { gte: since } },
      _count: { _all: true },
      _sum: { costMicroUsd: true },
    });
    return { runs: agg._count._all, costMicroUsd: Number(agg._sum.costMicroUsd ?? 0n) };
  }
}
