import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type ExportJobRecord = Prisma.ExportJobGetPayload<object>;

/** Export jobs; the worker fills in progress and the file. */
@Injectable()
export class ExportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  create(data: Prisma.ExportJobUncheckedCreateInput, db: DbClient): Promise<ExportJobRecord> {
    return db.exportJob.create({ data });
  }

  /** One of this person's exports. */
  findOwn(id: string, userId: string): Promise<ExportJobRecord | null> {
    return this.prisma.client.exportJob.findFirst({ where: { id, createdBy: userId } });
  }

  listOwn(userId: string, limit: number): Promise<ExportJobRecord[]> {
    return this.prisma.client.exportJob.findMany({
      where: { createdBy: userId },
      orderBy: { id: 'desc' },
      take: limit,
    });
  }
}
