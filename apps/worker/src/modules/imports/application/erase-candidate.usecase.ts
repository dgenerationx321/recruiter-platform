import { Injectable } from '@nestjs/common';
import { OutboxWriter, PrismaService } from '../../../infra/infra.module';
import { FilePurger } from '../../files';

export type EraseOutcome = 'erased' | 'missing';

/**
 * After a candidate erased their account (FR-ADM-13): open applications are withdrawn (the
 * same closing move as the stage machine's, recorded as the system's), rounds still ahead are
 * cancelled, and their resume and attachment files are deleted from storage.
 */
@Injectable()
export class EraseCandidateUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilePurger,
    private readonly outbox: OutboxWriter,
  ) {}

  async execute(candidateId: string): Promise<EraseOutcome> {
    const db = this.prisma.client;
    const candidate = await db.candidate.findUnique({
      where: { id: candidateId },
      select: { id: true, deletedAt: true },
    });
    if (!candidate?.deletedAt) return 'missing';
    const reason = await db.reasonCode.findFirst({
      where: { category: 'candidate_drop', name: 'Personal reasons' },
      select: { id: true },
    });

    const open = await db.application.findMany({
      where: { candidateId, status: { in: ['active', 'on_hold'] } },
    });
    for (const app of open) {
      await db.$transaction(async (tx) => {
        const { count } = await tx.application.updateMany({
          where: { id: app.id, version: app.version },
          data: { status: 'withdrawn', lastStageChangeAt: new Date(), version: { increment: 1 } },
        });
        if (count !== 1) return;
        await tx.applicationStageHistory.create({
          data: {
            applicationId: app.id,
            fromStage: app.stage,
            toStage: app.stage,
            fromStatus: app.status,
            toStatus: 'withdrawn',
            reasonCodeId: reason?.id ?? null,
            note: 'The candidate erased their account',
            actorId: null,
            actorType: 'system',
          },
        });
        await this.outbox.enqueue(tx, {
          type: 'application.stage_changed',
          aggregateType: 'application',
          aggregateId: app.id,
          payload: {
            v: 1,
            applicationId: app.id,
            from: { stage: app.stage, status: app.status },
            to: { stage: app.stage, status: 'withdrawn' },
          },
        });
      });
    }
    await db.interview.updateMany({
      where: { candidateId, status: { in: ['proposed', 'scheduled'] } },
      data: { status: 'cancelled', cancelReason: 'The candidate erased their account' },
    });

    const [docs, posts] = await Promise.all([
      db.candidateDocument.findMany({ where: { candidateId }, select: { fileId: true } }),
      db.conversationMessage.findMany({
        where: { candidateId, authorType: 'candidate', fileId: { not: null } },
        select: { fileId: true },
      }),
    ]);
    await this.files.purge([
      ...docs.map((d) => d.fileId),
      ...posts.flatMap((p) => (p.fileId ? [p.fileId] : [])),
    ]);
    await db.conversationMessage.updateMany({
      where: { candidateId, authorType: 'candidate' },
      data: { fileId: null },
    });
    return 'erased';
  }
}
