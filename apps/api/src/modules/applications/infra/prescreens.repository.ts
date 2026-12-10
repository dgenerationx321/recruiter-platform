import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

const WITH_TURNS = { turns: { orderBy: { id: 'asc' } } } as const satisfies Prisma.PreScreenInclude;
export type PreScreenRow = Prisma.PreScreenGetPayload<{ include: typeof WITH_TURNS }>;

/** Pre-screen chats and their turns (owned by the applications module). */
@Injectable()
export class PreScreensRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  latest(applicationId: string): Promise<PreScreenRow | null> {
    return this.db.preScreen.findFirst({
      where: { applicationId },
      include: WITH_TURNS,
      orderBy: { createdAt: 'desc' },
    });
  }

  byTokenHash(tokenHash: string, db: DbClient = this.db): Promise<PreScreenRow | null> {
    return db.preScreen.findUnique({ where: { tokenHash }, include: WITH_TURNS });
  }

  /** Row lock, so two quick answers cannot both be taken for the same question. */
  async lock(id: string, tx: Prisma.TransactionClient): Promise<void> {
    await tx.$queryRaw`SELECT id FROM pre_screens WHERE id = ${id} FOR UPDATE`;
  }

  closeOpen(applicationId: string, tx: Prisma.TransactionClient) {
    return tx.preScreen.updateMany({
      where: { applicationId, status: { in: ['sent', 'in_progress'] } },
      data: { status: 'cancelled' },
    });
  }

  /** The application's answers become the chat's (they replace any earlier ones). */
  async replaceAnswers(
    applicationId: string,
    rows: Prisma.ScreeningAnswerCreateManyInput[],
    knockoutFailed: boolean,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    await tx.screeningAnswer.deleteMany({ where: { applicationId } });
    if (rows.length > 0) await tx.screeningAnswer.createMany({ data: rows });
    await tx.application.update({ where: { id: applicationId }, data: { knockoutFailed } });
  }
}
