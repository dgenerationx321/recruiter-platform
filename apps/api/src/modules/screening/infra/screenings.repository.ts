import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type ScreeningRow = Prisma.AiScreeningGetPayload<object>;

/** AI screenings, scoped by the tenant org. Written by the worker; overrides come from here. */
@Injectable()
export class ScreeningsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  find(orgId: string, applicationId: string, db: DbClient = this.db): Promise<ScreeningRow | null> {
    return db.aiScreening.findFirst({ where: { applicationId, orgId } });
  }

  /** Marks applications as waiting for the worker; scores already there stay until replaced. */
  async markQueued(
    rows: { applicationId: string; orgId: string; jobId: string }[],
    db: DbClient,
  ): Promise<void> {
    for (const r of rows) {
      await db.aiScreening.upsert({
        where: { applicationId: r.applicationId },
        create: { ...r, status: 'queued' },
        update: { status: 'queued', error: null },
      });
    }
  }
}
