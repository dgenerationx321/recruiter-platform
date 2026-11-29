import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/infra.module';
import type { JobSource } from '../domain/job-document';

/** Reads a job and the names the index needs, in one query. */
@Injectable()
export class JobSourceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Null when the job no longer exists or was deleted. */
  async load(id: string): Promise<JobSource | null> {
    const job = await this.prisma.client.job.findFirst({
      where: { id, deletedAt: null },
      include: {
        clientOrg: { select: { id: true, name: true } },
        skills: { orderBy: { position: 'asc' }, include: { skill: { select: { name: true } } } },
        locations: {
          orderBy: { position: 'asc' },
          include: {
            location: { select: { name: true, kind: true, parent: { select: { name: true } } } },
          },
        },
        assignments: { select: { userId: true } },
      },
    });
    if (!job) return null;
    return {
      ...job,
      client: job.clientOrg,
      skills: job.skills.map((s) => ({
        id: s.skillId.toString(),
        name: s.skill.name,
        isMustHave: s.isMustHave,
        weight: s.weight,
      })),
      locations: job.locations.map((l) => ({
        id: l.locationId.toString(),
        name: l.location.name,
        // A state-wide job is "in" that state; a city is in its parent state.
        state: l.location.kind === 'state' ? l.location.name : (l.location.parent?.name ?? null),
      })),
      assigneeIds: job.assignments.map((a) => a.userId),
    };
  }
}
