import { Injectable } from '@nestjs/common';
import type { ImportRowOutcome } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type ImportJobRecord = Prisma.ImportJobGetPayload<{
  include: { file: { select: { originalName: true } } };
}>;

/** Bulk-import jobs and their per-row results (the worker fills them in). */
@Injectable()
export class ImportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  create(data: Prisma.ImportJobUncheckedCreateInput, db: DbClient): Promise<ImportJobRecord> {
    return db.importJob.create({ data, include: { file: { select: { originalName: true } } } });
  }

  find(id: string, orgId: string): Promise<ImportJobRecord | null> {
    return this.db.importJob.findFirst({
      where: { id, orgId },
      include: { file: { select: { originalName: true } } },
    });
  }

  list(orgId: string, filter: { cursor?: string | undefined; limit: number }) {
    return this.db.importJob.findMany({
      where: { orgId, ...(filter.cursor ? { id: { lt: filter.cursor } } : {}) },
      include: { file: { select: { originalName: true } } },
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  rows(
    importJobId: string,
    filter: { outcome?: ImportRowOutcome | undefined; after?: number | undefined; limit: number },
  ) {
    return this.db.importRow.findMany({
      where: {
        importJobId,
        ...(filter.outcome ? { outcome: filter.outcome } : {}),
        ...(filter.after !== undefined ? { rowNo: { gt: filter.after } } : {}),
      },
      orderBy: { rowNo: 'asc' },
      take: filter.limit + 1,
    });
  }

  candidateNames(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.candidate.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true, fullName: true },
    });
  }
}
