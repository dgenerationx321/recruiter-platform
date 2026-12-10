import { Injectable } from '@nestjs/common';
import type { ApplicationStage, ApplicationStatus } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';
import { INTERVIEW_INCLUDE } from './interviews.repository';
import { JOINING_INCLUDE } from './offers.repository';

const WITH_DETAIL = {
  history: { orderBy: { id: 'asc' } },
  answers: { orderBy: { createdAt: 'asc' } },
  calls: { orderBy: { calledAt: 'desc' }, take: 20 },
  qcReviews: { orderBy: { requestedAt: 'desc' }, take: 1 },
  consents: { orderBy: { requestedAt: 'desc' }, take: 1 },
  submission: true,
  interviews: { orderBy: { roundNo: 'asc' }, include: INTERVIEW_INCLUDE },
  offer: true,
  joining: { include: JOINING_INCLUDE },
} satisfies Prisma.ApplicationInclude;

export type ApplicationRow = Prisma.ApplicationGetPayload<object>;
export type ApplicationDetailRow = Prisma.ApplicationGetPayload<{ include: typeof WITH_DETAIL }>;

export interface HistoryWrite {
  applicationId: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  reasonCodeId?: bigint | null;
  note?: string | null;
  actorId: string | null;
  actorType: 'internal' | 'client' | 'candidate' | 'system';
}

/** Applications, always scoped by the tenant org. */
@Injectable()
export class ApplicationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  find(orgId: string, id: string, db: DbClient = this.db): Promise<ApplicationRow | null> {
    return db.application.findFirst({ where: { id, orgId } });
  }

  findDetail(orgId: string, id: string): Promise<ApplicationDetailRow | null> {
    return this.db.application.findFirst({ where: { id, orgId }, include: WITH_DETAIL });
  }

  findByJobAndCandidate(jobId: string, candidateId: string, db: DbClient = this.db) {
    return db.application.findUnique({ where: { jobId_candidateId: { jobId, candidateId } } });
  }

  /** Every candidate on a job, in any status. */
  async candidateIdsOnJob(orgId: string, jobId: string): Promise<string[]> {
    const rows = await this.db.application.findMany({
      where: { orgId, jobId },
      select: { candidateId: true },
      take: 10_000,
    });
    return rows.map((r) => r.candidateId);
  }

  /** Of these candidates, those already on the job. */
  async taggedCandidateIds(jobId: string, candidateIds: string[]): Promise<Set<string>> {
    const rows = await this.db.application.findMany({
      where: { jobId, candidateId: { in: candidateIds } },
      select: { candidateId: true },
    });
    return new Set(rows.map((r) => r.candidateId));
  }

  /** Newest stage change first; one extra row tells the caller another page exists. */
  listForJob(
    orgId: string,
    jobId: string,
    filter: {
      status: ApplicationStatus;
      stage?: ApplicationStage | undefined;
      cursor?: string | undefined;
      limit: number;
    },
  ): Promise<ApplicationRow[]> {
    return this.db.application.findMany({
      where: {
        orgId,
        jobId,
        status: filter.status,
        ...(filter.stage ? { stage: filter.stage } : {}),
        ...(filter.cursor ? { id: { lt: filter.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  listByIds(orgId: string, jobId: string, ids: string[]): Promise<ApplicationRow[]> {
    return this.db.application.findMany({ where: { orgId, jobId, id: { in: ids } } });
  }

  /** Active applications per stage and applications per status, for the pipeline header. */
  async counts(orgId: string, jobId: string) {
    const [byStage, byStatus] = await Promise.all([
      this.db.application.groupBy({
        by: ['stage'],
        where: { orgId, jobId, status: 'active' },
        _count: { _all: true },
      }),
      this.db.application.groupBy({
        by: ['status'],
        where: { orgId, jobId },
        _count: { _all: true },
      }),
    ]);
    return {
      stages: new Map(byStage.map((r) => [r.stage, r._count._all])),
      statuses: new Map(byStatus.map((r) => [r.status, r._count._all])),
    };
  }

  /** The candidate's applications, newest first, with history for the timeline. */
  listForCandidate(orgId: string, candidateId: string) {
    return this.db.application.findMany({
      where: { orgId, candidateId },
      include: {
        history: { orderBy: { id: 'asc' } },
        consents: { orderBy: { requestedAt: 'desc' }, take: 1 },
        interviews: { where: { status: { not: 'cancelled' } }, orderBy: { roundNo: 'asc' } },
        offer: true,
        joining: { select: { joinedOn: true, status: true } },
      },
      orderBy: { appliedAt: 'desc' },
      take: 200,
    });
  }

  create(data: Prisma.ApplicationUncheckedCreateInput, db: DbClient) {
    return db.application.create({ data });
  }

  addAnswers(rows: Prisma.ScreeningAnswerCreateManyInput[], db: DbClient) {
    return rows.length > 0 ? db.screeningAnswer.createMany({ data: rows }) : Promise.resolve();
  }

  /** Optimistic update of stage and status; false when it changed since `version` was read. */
  async moveIfVersion(
    id: string,
    version: number,
    next: { stage: ApplicationStage; status: ApplicationStatus },
    actorId: string | null,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.application.updateMany({
      where: { id, version },
      data: {
        stage: next.stage,
        status: next.status,
        lastStageChangeAt: new Date(),
        updatedBy: actorId,
        version: { increment: 1 },
      },
    });
    return count === 1;
  }

  addCall(data: Prisma.ScreeningCallUncheckedCreateInput, db: DbClient) {
    return db.screeningCall.create({ data });
  }

  pendingQc(applicationId: string, db: DbClient = this.db) {
    return db.qcReview.findFirst({ where: { applicationId, status: 'pending' } });
  }

  addQc(data: Prisma.QcReviewUncheckedCreateInput, db: DbClient) {
    return db.qcReview.create({ data });
  }

  /** Decides a pending review; false when someone else decided it first. */
  async decideQc(
    id: string,
    data: Prisma.QcReviewUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.qcReview.updateMany({ where: { id, status: 'pending' }, data });
    return count === 1;
  }

  /** Reviews waiting for a screener, oldest first. */
  qcQueue(orgId: string, limit: number) {
    return this.db.qcReview.findMany({
      where: { orgId, status: 'pending' },
      include: { application: true },
      orderBy: { requestedAt: 'asc' },
      take: limit,
    });
  }

  latestConsent(applicationId: string, db: DbClient = this.db) {
    return db.consent.findFirst({ where: { applicationId }, orderBy: { requestedAt: 'desc' } });
  }

  findConsent(orgId: string, id: string) {
    return this.db.consent.findFirst({ where: { id, orgId }, include: { application: true } });
  }

  addConsent(data: Prisma.ConsentUncheckedCreateInput, db: DbClient) {
    return db.consent.create({ data });
  }

  /** Records the candidate's answer; false when it was already answered. */
  async answerConsent(id: string, status: 'accepted' | 'declined', db: DbClient) {
    const { count } = await db.consent.updateMany({
      where: { id, status: 'pending' },
      data: { status, respondedAt: new Date() },
    });
    return count === 1;
  }

  /** Who owns the candidate for this client now, if anyone. */
  activeOwnership(candidateId: string, clientOrgId: string, now: Date, db: DbClient = this.db) {
    return db.candidateOwnership.findFirst({
      where: { candidateId, clientOrgId, expiresAt: { gt: now } },
      orderBy: { expiresAt: 'desc' },
    });
  }

  /** A submission of the candidate to the client since `since`, other than this application's. */
  recentSubmission(
    candidateId: string,
    clientOrgId: string,
    since: Date,
    applicationId: string,
    db: DbClient = this.db,
  ) {
    return db.submission.findFirst({
      where: {
        candidateId,
        clientOrgId,
        createdAt: { gte: since },
        applicationId: { not: applicationId },
      },
    });
  }

  /** The client's decision on this application's submission, if it was submitted. */
  async clientStatus(applicationId: string, db: DbClient = this.db): Promise<string | null> {
    const row = await db.submission.findUnique({
      where: { applicationId },
      select: { clientStatus: true },
    });
    return row?.clientStatus ?? null;
  }

  addSubmission(data: Prisma.SubmissionUncheckedCreateInput, db: DbClient) {
    return db.submission.create({ data });
  }

  addOwnership(data: Prisma.CandidateOwnershipUncheckedCreateInput, db: DbClient) {
    return db.candidateOwnership.create({ data });
  }

  /**
   * A client's submissions, newest first, with what the client view needs. `applicationIds`
   * narrows an interviewer to the profiles on their panels.
   */
  clientSubmissions(
    orgId: string,
    clientOrgId: string,
    where: { jobId?: string; id?: string; applicationIds?: string[] | undefined },
  ) {
    const { applicationIds, ...rest } = where;
    return this.db.submission.findMany({
      where: {
        orgId,
        clientOrgId,
        ...rest,
        ...(applicationIds ? { applicationId: { in: applicationIds } } : {}),
      },
      include: {
        application: {
          include: {
            calls: { where: { outcome: 'interested' }, orderBy: { calledAt: 'desc' }, take: 1 },
            // Read-only: the AI summary the client is allowed to see (docs/prd.md §6.3).
            screening: { select: { summary: true } },
            interviews: { orderBy: { roundNo: 'asc' }, include: INTERVIEW_INCLUDE },
            offer: true,
            joining: { include: JOINING_INCLUDE },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  }

  /** Records the client's decision; false when it changed since `version` was read. */
  async decideSubmission(
    id: string,
    version: number,
    data: Prisma.SubmissionUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.submission.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  addHistory(entry: HistoryWrite, db: DbClient) {
    return db.applicationStageHistory.create({
      data: {
        applicationId: entry.applicationId,
        fromStage: entry.fromStage,
        toStage: entry.toStage,
        fromStatus: entry.fromStatus,
        toStatus: entry.toStatus,
        reasonCodeId: entry.reasonCodeId ?? null,
        note: entry.note ?? null,
        actorId: entry.actorId,
        actorType: entry.actorType,
      },
    });
  }
}
