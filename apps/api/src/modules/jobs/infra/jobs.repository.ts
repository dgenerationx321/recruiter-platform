import { Injectable } from '@nestjs/common';
import type { AssignmentRole, JobStatus } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';
import type { JobScope } from '../domain/job-policy';

const WITH_LINKS = {
  skills: { orderBy: { position: 'asc' } },
  locations: { orderBy: { position: 'asc' } },
  assignments: { orderBy: { assignedAt: 'asc' } },
} satisfies Prisma.JobInclude;

const WITH_DETAIL = {
  ...WITH_LINKS,
  questions: { orderBy: { position: 'asc' } },
  history: { orderBy: { id: 'asc' } },
} satisfies Prisma.JobInclude;

const WITH_BOARD = {
  skills: { orderBy: [{ isMustHave: 'desc' }, { position: 'asc' }] },
  locations: { orderBy: { position: 'asc' } },
} satisfies Prisma.JobInclude;

const WITH_BOARD_DETAIL = {
  ...WITH_BOARD,
  questions: { orderBy: { position: 'asc' } },
} satisfies Prisma.JobInclude;

export type BoardJobRecord = Prisma.JobGetPayload<{ include: typeof WITH_BOARD }>;
export type BoardJobDetailRecord = Prisma.JobGetPayload<{ include: typeof WITH_BOARD_DETAIL }>;

/** Rows the public job board may show: live, not internal, published and still open. */
export function boardWhere(orgId: string, now: Date): Prisma.JobWhereInput {
  return {
    orgId,
    deletedAt: null,
    status: 'live',
    visibility: { in: ['public', 'confidential'] },
    publishedAt: { not: null },
    OR: [{ closesAt: null }, { closesAt: { gt: now } }],
  };
}

export type JobListRecord = Prisma.JobGetPayload<{ include: typeof WITH_LINKS }>;
export type JobRecord = Prisma.JobGetPayload<{ include: typeof WITH_DETAIL }>;

export interface JobListFilter {
  scope: JobScope;
  q?: string | undefined;
  statuses?: JobStatus[] | undefined;
  clientOrgId?: string | undefined;
  assignedTo?: string | undefined;
  priority?: string | undefined;
  cursor?: string | undefined;
  limit: number;
}

export interface JobLinks {
  skills: { skillId: bigint; isMustHave: boolean; weight: number }[];
  locationIds: bigint[];
  questions: {
    prompt: string;
    type: string;
    options: string[] | null;
    isRequired: boolean;
    isKnockout: boolean;
    expectedAnswer: string | null;
  }[];
}

export interface HistoryWrite {
  jobId: string;
  action: string;
  fromStatus: JobStatus | null;
  toStatus: JobStatus;
  reasonCodeId?: bigint | null;
  note?: string | null;
  actorId: string | null;
  actorType: 'internal' | 'client' | 'system';
}

/** Prisma filter for the jobs a scope reaches. */
export function scopeWhere(scope: JobScope): Prisma.JobWhereInput {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'client':
      return { clientOrgId: scope.clientOrgId };
    case 'people':
      return {
        OR: [
          { createdBy: { in: scope.userIds } },
          { assignments: { some: { userId: { in: scope.userIds } } } },
          ...(scope.clientIds.length > 0 ? [{ clientOrgId: { in: scope.clientIds } }] : []),
        ],
      };
  }
}

@Injectable()
export class JobsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  /** Newest first; one extra row tells the caller whether another page exists. */
  list(orgId: string, filter: JobListFilter): Promise<JobListRecord[]> {
    return this.db.job.findMany({
      where: {
        AND: [
          { orgId, deletedAt: null },
          scopeWhere(filter.scope),
          filter.q ? { title: { contains: filter.q } } : {},
          filter.statuses ? { status: { in: filter.statuses } } : {},
          filter.clientOrgId ? { clientOrgId: filter.clientOrgId } : {},
          filter.priority ? { priority: filter.priority } : {},
          filter.assignedTo ? { assignments: { some: { userId: filter.assignedTo } } } : {},
          filter.cursor ? { id: { lt: filter.cursor } } : {},
        ],
      },
      include: WITH_LINKS,
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  find(id: string, orgId: string, db: DbClient = this.db): Promise<JobRecord | null> {
    return db.job.findFirst({ where: { id, orgId, deletedAt: null }, include: WITH_DETAIL });
  }

  /** Jobs as other modules see them (applications): questions, places and who works them. */
  /** What a job asks for, for matching candidates to it. */
  matchProfile(
    orgId: string,
    id: string,
  ): Promise<{
    id: string;
    title: string;
    description: string;
    minExpMonths: number | null;
    maxExpMonths: number | null;
    skills: { skillId: bigint; isMustHave: boolean; skill: { name: string } }[];
    locations: { locationId: bigint }[];
  } | null> {
    return this.db.job.findFirst({
      where: { orgId, id, deletedAt: null },
      select: {
        id: true,
        title: true,
        description: true,
        minExpMonths: true,
        maxExpMonths: true,
        skills: {
          select: { skillId: true, isMustHave: true, skill: { select: { name: true } } },
          orderBy: { position: 'asc' },
        },
        locations: { select: { locationId: true } },
      },
    });
  }

  /** Ids of jobs in a scope (reports and dashboards). */
  async idsInScope(
    orgId: string,
    scope:
      | { kind: 'client'; clientOrgId: string }
      | { kind: 'people'; userIds: string[]; clientIds: string[] },
  ): Promise<string[]> {
    const rows = await this.db.job.findMany({
      where: {
        orgId,
        deletedAt: null,
        ...(scope.kind === 'client'
          ? { clientOrgId: scope.clientOrgId }
          : {
              OR: [
                { createdBy: { in: scope.userIds } },
                { assignments: { some: { userId: { in: scope.userIds } } } },
                { clientOrgId: { in: scope.clientIds } },
              ],
            }),
      },
      select: { id: true },
      take: 10_000,
    });
    return rows.map((r) => r.id);
  }

  listForGate(orgId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.job.findMany({
      where: { orgId, id: { in: ids }, deletedAt: null },
      include: {
        questions: { orderBy: { position: 'asc' } },
        locations: { orderBy: { position: 'asc' } },
        assignments: { select: { userId: true } },
      },
    });
  }

  /** Job-board rows for search hits; anything no longer on the board drops out. */
  listBoardByIds(orgId: string, ids: string[], now: Date): Promise<BoardJobRecord[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.job.findMany({
      where: { ...boardWhere(orgId, now), id: { in: ids } },
      include: WITH_BOARD,
    });
  }

  findBoardBySlug(orgId: string, slug: string, now: Date): Promise<BoardJobDetailRecord | null> {
    return this.db.job.findFirst({
      where: { ...boardWhere(orgId, now), slug },
      include: WITH_BOARD_DETAIL,
    });
  }

  /** Every job on the board, newest first, for the sitemap (capped at one sitemap file). */
  boardSitemap(orgId: string, now: Date): Promise<{ slug: string; updatedAt: Date }[]> {
    return this.db.job.findMany({
      where: boardWhere(orgId, now),
      select: { slug: true, updatedAt: true },
      orderBy: { publishedAt: 'desc' },
      take: 50_000,
    });
  }

  create(data: Prisma.JobUncheckedCreateInput, links: JobLinks, db: DbClient) {
    return db.job.create({ data: { ...data, ...linkCreates(links) } });
  }

  /** Optimistic update; false when the job changed since `version` was read. */
  async updateIfVersion(
    id: string,
    version: number,
    data: Prisma.JobUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const result = await db.job.updateMany({
      where: { id, version, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  }

  /** Replaces whichever link lists were sent. */
  async replaceLinks(jobId: string, links: Partial<JobLinks>, db: DbClient): Promise<void> {
    if (links.skills) {
      await db.jobSkill.deleteMany({ where: { jobId } });
      await db.jobSkill.createMany({
        data: links.skills.map((skill, position) => ({ jobId, position, ...skill })),
      });
    }
    if (links.locationIds) {
      await db.jobLocation.deleteMany({ where: { jobId } });
      await db.jobLocation.createMany({
        data: links.locationIds.map((locationId, position) => ({ jobId, locationId, position })),
      });
    }
    if (links.questions) {
      await db.jobScreeningQuestion.deleteMany({ where: { jobId } });
      await db.jobScreeningQuestion.createMany({
        data: links.questions.map((question, position) => ({
          jobId,
          ...questionRow(question, position),
        })),
      });
    }
  }

  async replaceAssignments(
    jobId: string,
    assignments: { userId: string; role: AssignmentRole }[],
    assignedBy: string,
    db: DbClient,
  ): Promise<void> {
    const current = await db.jobAssignment.findMany({ where: { jobId } });
    const wanted = new Map(assignments.map((a) => [a.userId, a.role]));
    const gone = current.filter((row) => !wanted.has(row.userId)).map((row) => row.userId);
    if (gone.length > 0)
      await db.jobAssignment.deleteMany({ where: { jobId, userId: { in: gone } } });
    for (const [userId, role] of wanted) {
      const existing = current.find((row) => row.userId === userId);
      if (!existing) {
        await db.jobAssignment.create({ data: { jobId, userId, role, assignedBy } });
      } else if (existing.role !== role) {
        // A role change counts as a new assignment for workload and SLA purposes.
        await db.jobAssignment.update({
          where: { jobId_userId: { jobId, userId } },
          data: { role, assignedBy, assignedAt: new Date() },
        });
      }
    }
  }

  addHistory(entry: HistoryWrite, db: DbClient) {
    return db.jobStatusHistory.create({ data: entry });
  }

  /** Assignment counts per person on open jobs, for the workload view. */
  workload(orgId: string, userIds: string[] | undefined) {
    return this.db.jobAssignment.findMany({
      where: {
        ...(userIds ? { userId: { in: userIds } } : {}),
        job: { orgId, deletedAt: null, status: { in: ['live', 'on_hold'] } },
      },
      select: { userId: true, role: true, job: { select: { status: true, openings: true } } },
    });
  }
}

function questionRow(question: JobLinks['questions'][number], position: number) {
  return {
    position,
    prompt: question.prompt,
    type: question.type,
    options: question.options ?? undefined,
    isRequired: question.isRequired,
    isKnockout: question.isKnockout,
    expectedAnswer: question.expectedAnswer,
  };
}

function linkCreates(links: JobLinks) {
  return {
    skills: {
      create: links.skills.map((skill, position) => ({ position, ...skill })),
    },
    locations: {
      create: links.locationIds.map((locationId, position) => ({ locationId, position })),
    },
    questions: {
      create: links.questions.map((question, position) => questionRow(question, position)),
    },
  } satisfies Partial<Prisma.JobUncheckedCreateInput>;
}
