import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export const INVOICE_INCLUDE = {
  items: { orderBy: { position: 'asc' } },
  payments: { orderBy: { receivedOn: 'asc' } },
  creditNotes: { orderBy: { issuedOn: 'asc' } },
} as const satisfies Prisma.InvoiceInclude;
export type InvoiceRow = Prisma.InvoiceGetPayload<object>;
export type InvoiceFull = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

@Injectable()
export class InvoicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  get db(): DbClient {
    return this.prisma.client;
  }

  find(id: string, db: DbClient = this.prisma.client): Promise<InvoiceFull | null> {
    return db.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
  }

  async page(
    where: Prisma.InvoiceWhereInput,
    page: number,
    pageSize: number,
  ): Promise<{ rows: InvoiceRow[]; total: number }> {
    const [rows, total] = await Promise.all([
      this.prisma.client.invoice.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.client.invoice.count({ where }),
    ]);
    return { rows, total };
  }

  /** Issued invoices (not drafts or cancelled), for the revenue summary. */
  billed(): Promise<InvoiceRow[]> {
    return this.prisma.client.invoice.findMany({
      where: { status: { in: ['issued', 'partially_paid', 'paid'] } },
    });
  }

  /** The next number in a series; the row lock keeps numbers gap-free under concurrency. */
  async nextNumber(series: string, tx: Prisma.TransactionClient): Promise<number> {
    const row = await tx.documentSequence.upsert({
      where: { series },
      create: { series, last: 1 },
      update: { last: { increment: 1 } },
    });
    return row.last;
  }
}
