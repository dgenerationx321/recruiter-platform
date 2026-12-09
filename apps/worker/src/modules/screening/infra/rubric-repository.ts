import { Injectable } from '@nestjs/common';
import { htmlToText, type RubricCriterion } from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';

/** What rubric generation reads and writes. */
@Injectable()
export class RubricRepository {
  constructor(private readonly prisma: PrismaService) {}

  async loadJob(jobId: string) {
    const job = await this.prisma.client.job.findFirst({
      where: { id: jobId, deletedAt: null },
      include: {
        skills: { orderBy: { position: 'asc' }, include: { skill: { select: { name: true } } } },
        rubric: true,
      },
    });
    if (!job) return null;
    return {
      id: job.id,
      orgId: job.orgId,
      title: job.title,
      description: htmlToText(job.description),
      minExpMonths: job.minExpMonths,
      maxExpMonths: job.maxExpMonths,
      skills: job.skills.map((s) => ({
        name: s.skill.name,
        isMustHave: s.isMustHave,
        weight: s.weight,
      })),
      rubric: job.rubric,
    };
  }

  /**
   * Stores a generated rubric unless people have taken it over: an edited or locked rubric is
   * never replaced by AI. Returns what happened.
   */
  async saveGenerated(
    jobId: string,
    orgId: string,
    criteria: RubricCriterion[],
  ): Promise<'created' | 'replaced' | 'kept'> {
    const json = criteria as unknown as Prisma.InputJsonValue;
    const now = new Date();
    return this.prisma.client.$transaction(async (tx) => {
      const current = await tx.jobRubric.findUnique({ where: { jobId } });
      if (!current) {
        await tx.jobRubric.create({
          data: { jobId, orgId, status: 'draft', source: 'ai', criteria: json, generatedAt: now },
        });
        return 'created';
      }
      if (current.source !== 'ai' || current.status !== 'draft') return 'kept';
      const { count } = await tx.jobRubric.updateMany({
        where: { jobId, version: current.version, source: 'ai', status: 'draft' },
        data: { criteria: json, generatedAt: now, version: { increment: 1 } },
      });
      return count === 1 ? 'replaced' : 'kept';
    });
  }
}
