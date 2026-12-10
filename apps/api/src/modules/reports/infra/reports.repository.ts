import { Injectable } from '@nestjs/common';
import type { DbClient } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** Jobs a report covers: every job, or these ids. */
export type JobFilter = 'all' | string[];

/** One group of a count. */
export interface Tally {
  key: string | null;
  count: number;
}

const tally = <K extends string>(
  rows: ({ _count: { _all: number } } & Record<K, unknown>)[],
  key: K,
): Tally[] => rows.map((r) => ({ key: (r[key] as string | null) ?? null, count: r._count._all }));

const byJob = (jobs: JobFilter) => (jobs === 'all' ? {} : { jobId: { in: jobs } });

/**
 * Read-only queries across the hiring tables for reports and dashboards (ADR 0021). Reporting
 * reads other modules' tables but never writes them; every query is tenant- and job-scoped.
 */
@Injectable()
export class ReportsRepository {
  constructor(private readonly prisma: PrismaService) {}

  private get db(): DbClient {
    return this.prisma.client;
  }

  async stagesReached(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.application.groupBy({
      by: ['stage'],
      where: { orgId, ...byJob(jobs), appliedAt: { gte: start, lt: end } },
      _count: { _all: true },
    });
    return tally(rows, 'stage');
  }

  async callsBy(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.screeningCall.groupBy({
      by: ['recruiterId'],
      where: {
        orgId,
        calledAt: { gte: start, lt: end },
        ...(jobs === 'all' ? {} : { application: { jobId: { in: jobs } } }),
      },
      _count: { _all: true },
    });
    return tally(rows, 'recruiterId');
  }

  async addedBy(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.application.groupBy({
      by: ['createdBy'],
      where: {
        orgId,
        ...byJob(jobs),
        createdAt: { gte: start, lt: end },
        source: { not: 'applied' },
      },
      _count: { _all: true },
    });
    return tally(rows, 'createdBy');
  }

  async submittedBy(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.submission.groupBy({
      by: ['submittedBy'],
      where: { orgId, ...byJob(jobs), createdAt: { gte: start, lt: end } },
      _count: { _all: true },
    });
    return tally(rows, 'submittedBy');
  }

  /** Owners of applications that got an interview, an offer or a hire in the period. */
  async ownersOf(orgId: string, jobs: JobFilter, start: Date, end: Date) {
    const range = { gte: start, lt: end };
    const [interviews, offers, hires] = await Promise.all([
      this.db.interview.findMany({
        where: { orgId, ...byJob(jobs), createdAt: range },
        select: { application: { select: { ownerRecruiterId: true } } },
      }),
      this.db.offer.findMany({
        where: { orgId, ...byJob(jobs), createdAt: range },
        select: { application: { select: { ownerRecruiterId: true } } },
      }),
      this.db.joining.findMany({
        where: { orgId, ...byJob(jobs), status: { in: ['joined', 'exited'] }, createdAt: range },
        select: { application: { select: { ownerRecruiterId: true } } },
      }),
    ]);
    const owners = (rows: { application: { ownerRecruiterId: string | null } }[]) =>
      rows.flatMap((r) => (r.application.ownerRecruiterId ? [r.application.ownerRecruiterId] : []));
    return { interviews: owners(interviews), offers: owners(offers), hires: owners(hires) };
  }

  liveJobsPublishedBefore(
    orgId: string,
    jobs: JobFilter,
    cutoff: Date,
  ): Promise<
    { id: string; title: string; publishedAt: Date | null; clientOrg: { name: string } }[]
  > {
    return this.db.job.findMany({
      where: {
        orgId,
        deletedAt: null,
        status: 'live',
        publishedAt: { lte: cutoff },
        ...(jobs === 'all' ? {} : { id: { in: jobs } }),
      },
      select: { id: true, title: true, publishedAt: true, clientOrg: { select: { name: true } } },
      take: 500,
    });
  }

  async submissionCounts(jobIds: string[]): Promise<Map<string, number>> {
    if (jobIds.length === 0) return new Map();
    const rows = await this.db.submission.groupBy({
      by: ['jobId'],
      where: { jobId: { in: jobIds } },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.jobId, r._count._all]));
  }

  pendingSubmissions(
    orgId: string,
    jobs: JobFilter,
    cutoff: Date,
  ): Promise<
    {
      id: string;
      applicationId: string;
      jobId: string;
      createdAt: Date;
      application: {
        candidate: { fullName: string | null };
        job: { title: string; clientOrg: { name: string } };
      };
    }[]
  > {
    return this.db.submission.findMany({
      where: { orgId, ...byJob(jobs), clientStatus: 'pending', createdAt: { lte: cutoff } },
      select: {
        id: true,
        applicationId: true,
        jobId: true,
        createdAt: true,
        application: {
          select: {
            candidate: { select: { fullName: true } },
            job: { select: { title: true, clientOrg: { select: { name: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
  }

  async offersIn(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.offer.groupBy({
      by: ['status'],
      where: { orgId, ...byJob(jobs), createdAt: { gte: start, lt: end } },
      _count: { _all: true },
    });
    return tally(rows, 'status');
  }

  async joiningsIn(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<Tally[]> {
    const rows = await this.db.joining.groupBy({
      by: ['status'],
      where: { orgId, ...byJob(jobs), createdAt: { gte: start, lt: end } },
      _count: { _all: true },
    });
    return tally(rows, 'status');
  }

  /** Reasons behind declined offers and no-shows in the period. */
  async dropReasonIds(orgId: string, jobs: JobFilter, start: Date, end: Date): Promise<bigint[]> {
    const range = { gte: start, lt: end };
    const [offers, joinings] = await Promise.all([
      this.db.offer.findMany({
        where: {
          orgId,
          ...byJob(jobs),
          status: 'declined',
          updatedAt: range,
          reasonCodeId: { not: null },
        },
        select: { reasonCodeId: true },
      }),
      this.db.joining.findMany({
        where: {
          orgId,
          ...byJob(jobs),
          status: 'no_show',
          createdAt: range,
          reasonCodeId: { not: null },
        },
        select: { reasonCodeId: true },
      }),
    ]);
    return [...offers, ...joinings].flatMap((r) => (r.reasonCodeId ? [r.reasonCodeId] : []));
  }

  openJobs(
    orgId: string,
    jobs: JobFilter,
  ): Promise<{ id: string; publishedAt: Date | null; createdAt: Date }[]> {
    return this.db.job.findMany({
      where: {
        orgId,
        deletedAt: null,
        status: { in: ['live', 'on_hold'] },
        ...(jobs === 'all' ? {} : { id: { in: jobs } }),
      },
      select: { id: true, publishedAt: true, createdAt: true },
      take: 5_000,
    });
  }

  // ── Dashboards ──

  myOpenJobs(
    orgId: string,
    userId: string,
  ): Promise<
    {
      id: string;
      title: string;
      status: string;
      publishedAt: Date | null;
      clientOrg: { name: string };
    }[]
  > {
    return this.db.job.findMany({
      where: {
        orgId,
        deletedAt: null,
        status: { in: ['live', 'on_hold'] },
        assignments: { some: { userId } },
      },
      select: {
        id: true,
        title: true,
        status: true,
        publishedAt: true,
        clientOrg: { select: { name: true } },
      },
      orderBy: { publishedAt: 'asc' },
      take: 30,
    });
  }

  async activeCounts(jobIds: string[]): Promise<Map<string, number>> {
    if (jobIds.length === 0) return new Map();
    const rows = await this.db.application.groupBy({
      by: ['jobId'],
      where: { jobId: { in: jobIds }, status: 'active' },
      _count: { _all: true },
    });
    return new Map(rows.map((r) => [r.jobId, r._count._all]));
  }

  taskCounts(orgId: string, userId: string, now: Date, dayEnd: Date): Promise<[number, number]> {
    return Promise.all([
      this.db.task.count({
        where: { orgId, assigneeId: userId, status: 'open', dueAt: { gte: now, lt: dayEnd } },
      }),
      this.db.task.count({
        where: { orgId, assigneeId: userId, status: 'open', dueAt: { lt: now } },
      }),
    ]);
  }

  followUpsDue(orgId: string, userId: string, today: Date): Promise<number> {
    return this.db.joiningFollowUp.count({
      where: {
        doneAt: null,
        dueOn: { lte: today },
        joining: {
          orgId,
          status: 'joined',
          OR: [
            { application: { ownerRecruiterId: userId } },
            { application: { job: { assignments: { some: { userId } } } } },
          ],
        },
      },
    });
  }

  submittedSince(orgId: string, userId: string, since: Date): Promise<number> {
    return this.db.submission.count({
      where: { orgId, submittedBy: userId, createdAt: { gte: since } },
    });
  }

  qcWaiting(orgId: string): Promise<number> {
    return this.db.qcReview.count({ where: { orgId, status: 'pending' } });
  }

  interviewsForAssignee(orgId: string, userId: string, from: Date, to: Date): Promise<number> {
    return this.db.interview.count({
      where: {
        orgId,
        status: 'scheduled',
        scheduledStart: { gte: from, lt: to },
        application: { job: { assignments: { some: { userId } } } },
      },
    });
  }

  async clientCounts(
    orgId: string,
    clientOrgId: string,
    from: Date,
    to: Date,
    panelistId?: string,
  ) {
    const [openJobs, awaiting, interviews, hires, submitted, shortlisted, interviewed, offered] =
      await Promise.all([
        this.db.job.count({
          where: { clientOrgId, deletedAt: null, status: { in: ['live', 'on_hold'] } },
        }),
        this.db.submission.count({ where: { orgId, clientOrgId, clientStatus: 'pending' } }),
        this.db.interview.count({
          where: {
            orgId,
            clientOrgId,
            status: 'scheduled',
            scheduledStart: { gte: from, lt: to },
            ...(panelistId ? { participants: { some: { userId: panelistId } } } : {}),
          },
        }),
        this.db.joining.count({
          where: { orgId, clientOrgId, status: { in: ['joined', 'exited'] } },
        }),
        this.db.submission.count({ where: { orgId, clientOrgId } }),
        this.db.submission.count({ where: { orgId, clientOrgId, clientStatus: 'shortlisted' } }),
        this.db.application.count({
          where: { orgId, clientOrgId, interviews: { some: { status: 'completed' } } },
        }),
        this.db.offer.count({ where: { orgId, clientOrgId } }),
      ]);
    return { openJobs, awaiting, interviews, hires, submitted, shortlisted, interviewed, offered };
  }
}
