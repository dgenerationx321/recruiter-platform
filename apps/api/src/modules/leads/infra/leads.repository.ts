import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type LeadRow = Prisma.LeadGetPayload<object>;
export type LeadWithNotes = Prisma.LeadGetPayload<{ include: { notes: true } }>;

@Injectable()
export class LeadsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db() {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  find(id: string): Promise<LeadWithNotes | null> {
    return this.prisma.client.lead.findFirst({
      where: { id, deletedAt: null },
      include: { notes: { orderBy: { createdAt: 'desc' } } },
    });
  }

  list(where: Prisma.LeadWhereInput, take = 500): Promise<LeadRow[]> {
    return this.prisma.client.lead.findMany({
      where: { ...where, deletedAt: null },
      orderBy: [{ updatedAt: 'desc' }],
      take,
    });
  }

  async counts(where: Prisma.LeadWhereInput): Promise<Map<string, number>> {
    const rows = await this.prisma.client.lead.groupBy({
      by: ['stage'],
      where: { ...where, deletedAt: null },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.stage, r._count._all]));
  }

  /** An open lead from the same email, so a second form submission does not duplicate it. */
  openByEmail(email: string): Promise<LeadRow | null> {
    return this.prisma.client.lead.findFirst({
      where: { email, deletedAt: null, stage: { in: ['new', 'contacted', 'proposal'] } },
      orderBy: { createdAt: 'desc' },
    });
  }
}
