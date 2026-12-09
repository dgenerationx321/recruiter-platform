import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type RubricRow = Prisma.JobRubricGetPayload<object>;

/** Job rubrics, scoped by the tenant org. */
@Injectable()
export class RubricsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  find(orgId: string, jobId: string, db: DbClient = this.db): Promise<RubricRow | null> {
    return db.jobRubric.findFirst({ where: { jobId, orgId } });
  }

  /** Optimistic update; false when the rubric changed since `version` was read. */
  async updateIfVersion(
    jobId: string,
    version: number,
    data: Prisma.JobRubricUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.jobRubric.updateMany({
      where: { jobId, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }
}
