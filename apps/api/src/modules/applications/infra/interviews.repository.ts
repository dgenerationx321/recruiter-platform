import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** What every interview read carries: the panel and the scorecards. */
export const INTERVIEW_INCLUDE = {
  participants: { orderBy: { createdAt: 'asc' } },
  feedback: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.InterviewInclude;

export type InterviewRow = Prisma.InterviewGetPayload<{ include: typeof INTERVIEW_INCLUDE }>;

const WITH_CONTEXT = {
  ...INTERVIEW_INCLUDE,
  application: { include: { submission: { select: { id: true, clientStatus: true } } } },
} satisfies Prisma.InterviewInclude;

export type InterviewContextRow = Prisma.InterviewGetPayload<{ include: typeof WITH_CONTEXT }>;

/** Interview rounds, always scoped by the tenant org (and the client org for client reads). */
@Injectable()
export class InterviewsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  /** A round with its application and submission, for any change to it. */
  find(orgId: string, id: string, db: DbClient = this.db): Promise<InterviewContextRow | null> {
    return db.interview.findFirst({ where: { id, orgId }, include: WITH_CONTEXT });
  }

  forApplication(applicationId: string, db: DbClient = this.db): Promise<InterviewRow[]> {
    return db.interview.findMany({
      where: { applicationId },
      include: INTERVIEW_INCLUDE,
      orderBy: { roundNo: 'asc' },
    });
  }

  async nextRound(applicationId: string, db: DbClient): Promise<number> {
    const last = await db.interview.aggregate({
      where: { applicationId },
      _max: { roundNo: true },
    });
    return (last._max.roundNo ?? 0) + 1;
  }

  async create(
    data: Prisma.InterviewUncheckedCreateInput,
    interviewerIds: string[],
    db: DbClient,
  ): Promise<void> {
    await db.interview.create({ data });
    if (interviewerIds.length > 0) {
      await db.interviewParticipant.createMany({
        data: interviewerIds.map((userId) => ({ interviewId: data.id, userId })),
      });
    }
  }

  /** Optimistic update; false when the round changed since `version` was read. */
  async updateIfVersion(
    id: string,
    version: number,
    data: Prisma.InterviewUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.interview.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  /** Records the candidate's request once; false when one is already waiting. */
  async requestReschedule(id: string, note: string, db: DbClient): Promise<boolean> {
    const { count } = await db.interview.updateMany({
      where: { id, status: 'scheduled', rescheduleRequestedAt: null },
      data: { rescheduleNote: note, rescheduleRequestedAt: new Date(), version: { increment: 1 } },
    });
    return count === 1;
  }

  /** One scorecard per interviewer per round; sending again replaces it. */
  upsertFeedback(
    data: Prisma.InterviewFeedbackUncheckedCreateInput,
    db: DbClient,
  ): Promise<{ id: string }> {
    const { id: _id, interviewId, userId, ...rest } = data;
    return db.interviewFeedback.upsert({
      where: { interviewId_userId: { interviewId, userId } },
      create: data,
      update: rest,
      select: { id: true },
    });
  }

  /** The client's rounds, by time; an interviewer's own rounds only when `participantId` is set. */
  clientList(
    orgId: string,
    clientOrgId: string,
    filter: { when: 'upcoming' | 'past' | 'all'; now: Date; participantId?: string | undefined },
  ) {
    const time: Prisma.InterviewWhereInput =
      filter.when === 'upcoming'
        ? {
            OR: [
              { status: 'proposed' },
              { status: 'scheduled', scheduledEnd: { gte: filter.now } },
            ],
          }
        : filter.when === 'past'
          ? {
              OR: [
                { status: { in: ['completed', 'no_show', 'cancelled'] } },
                { status: 'scheduled', scheduledEnd: { lt: filter.now } },
              ],
            }
          : {};
    return this.db.interview.findMany({
      where: {
        orgId,
        clientOrgId,
        ...time,
        ...(filter.participantId
          ? { participants: { some: { userId: filter.participantId } } }
          : {}),
      },
      include: {
        participants: { select: { userId: true } },
        feedback: { select: { userId: true } },
        application: { select: { submission: { select: { id: true } } } },
      },
      orderBy: [{ scheduledStart: filter.when === 'past' ? 'desc' : 'asc' }, { createdAt: 'asc' }],
      take: 200,
    });
  }

  /** Applications on whose panels this user sits (an interviewer's "own" scope). */
  async applicationIdsFor(userId: string): Promise<string[]> {
    const rows = await this.db.interviewParticipant.findMany({
      where: { userId },
      select: { interview: { select: { applicationId: true } } },
      take: 1_000,
    });
    return [...new Set(rows.map((r) => r.interview.applicationId))];
  }

  /**
   * Rounds with a time for one person's calendar: theirs as the candidate, or as panel member,
   * scheduler or the application's recruiter. Cancelled rounds stay so calendars drop them.
   */
  forCalendar(
    orgId: string,
    who: { candidateId: string } | { userId: string },
    since: Date,
  ): Promise<CalendarRow[]> {
    return this.db.interview.findMany({
      where: {
        orgId,
        status: { in: ['scheduled', 'completed', 'cancelled'] },
        scheduledStart: { gte: since, not: null },
        ...('candidateId' in who
          ? { candidateId: who.candidateId }
          : {
              OR: [
                { participants: { some: { userId: who.userId } } },
                { createdBy: who.userId },
                { application: { ownerRecruiterId: who.userId } },
              ],
            }),
      },
      select: {
        id: true,
        jobId: true,
        candidateId: true,
        roundNo: true,
        title: true,
        mode: true,
        status: true,
        scheduledStart: true,
        scheduledEnd: true,
        meetingLink: true,
        location: true,
        version: true,
      },
      orderBy: { scheduledStart: 'asc' },
      take: 500,
    });
  }
}

export interface CalendarRow {
  id: string;
  jobId: string;
  candidateId: string;
  roundNo: number;
  title: string;
  mode: string;
  status: string;
  scheduledStart: Date | null;
  scheduledEnd: Date | null;
  meetingLink: string | null;
  location: string | null;
  version: number;
}
