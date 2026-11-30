import { Injectable } from '@nestjs/common';
import type { ImportRowOutcome } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';

const COUNTER: Record<ImportRowOutcome, keyof Prisma.ImportJobUpdateInput> = {
  created: 'createdCount',
  duplicate: 'duplicateCount',
  failed: 'failedCount',
  skipped: 'skippedCount',
};

export interface RowResult {
  rowNo: number;
  label: string;
  outcome: ImportRowOutcome;
  candidateId?: string | null;
  message?: string | null;
}

/** Import jobs, their row results, and the candidates an import creates. */
@Injectable()
export class ImportRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 30_000 });
  }

  load(id: string) {
    return this.db.importJob.findUnique({ where: { id } });
  }

  /** Moves a queued (or interrupted) import to running; false once it has finished. */
  async start(id: string): Promise<boolean> {
    const result = await this.db.importJob.updateMany({
      where: { id, status: { in: ['queued', 'running'] } },
      data: { status: 'running', startedAt: new Date() },
    });
    return result.count === 1;
  }

  setTotal(id: string, total: number) {
    return this.db.importJob.update({ where: { id }, data: { totalRows: total } });
  }

  /** Rows a previous attempt already finished, so a retry carries on after them. */
  async finishedRows(id: string): Promise<Set<number>> {
    const rows = await this.db.importRow.findMany({
      where: { importJobId: id },
      select: { rowNo: true },
    });
    return new Set(rows.map((r) => r.rowNo));
  }

  /** Writes a row's result and counts it, in the caller's transaction when there is one. */
  async recordRow(importJobId: string, row: RowResult, db: DbClient = this.db): Promise<void> {
    await db.importRow.create({
      data: {
        importJobId,
        rowNo: row.rowNo,
        label: row.label.slice(0, 255) || `Row ${row.rowNo}`,
        outcome: row.outcome,
        candidateId: row.candidateId ?? null,
        message: row.message?.slice(0, 500) ?? null,
      },
    });
    await db.importJob.update({
      where: { id: importJobId },
      data: { processedRows: { increment: 1 }, [COUNTER[row.outcome]]: { increment: 1 } },
    });
  }

  finish(id: string) {
    return this.db.importJob.updateMany({
      where: { id, status: 'running' },
      data: { status: 'completed', finishedAt: new Date() },
    });
  }

  fail(id: string, error: string) {
    return this.db.importJob.updateMany({
      where: { id, status: { in: ['queued', 'running'] } },
      data: { status: 'failed', error: error.slice(0, 500), finishedAt: new Date() },
    });
  }

  /** The candidate who already has this email or phone (dedupe rule 1), if any. */
  async contactHolder(
    orgId: string,
    contact: { email: string | null; phone: string | null },
    db: DbClient = this.db,
  ): Promise<string | null> {
    const or = [
      ...(contact.email ? [{ email: contact.email }] : []),
      ...(contact.phone ? [{ phone: contact.phone }] : []),
    ];
    if (or.length === 0) return null;
    const holder = await db.candidate.findFirst({
      where: { orgId, OR: or },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return holder?.id ?? null;
  }

  createCandidate(data: Prisma.CandidateUncheckedCreateInput, db: DbClient) {
    return db.candidate.create({ data, select: { id: true } });
  }

  addSkills(candidateId: string, skillIds: string[], db: DbClient) {
    return db.candidateSkill.createMany({
      data: skillIds.map((skillId, position) => ({
        candidateId,
        skillId: BigInt(skillId),
        position,
      })),
      skipDuplicates: true,
    });
  }

  addResume(
    data: { id: string; candidateId: string; fileId: string; uploadedBy: string | null },
    db: DbClient,
  ) {
    return db.candidateDocument.create({
      data: { ...data, docType: 'resume', isPrimary: true, applyMode: 'fill' },
    });
  }
}
