import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CalendarEvent,
  type CalendarFeedCreated,
  type CalendarFeedStatus,
  calendarIcs,
  CommonErrorCode,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { PrismaService } from '../../../infra/prisma.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { ClientDirectory } from '../../organizations';
import { type CalendarRow, InterviewsRepository } from '../infra/interviews.repository';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Calendar not found', { status: HttpStatus.NOT_FOUND });
const MODE_LABEL: Record<string, string> = {
  video: 'Video call',
  phone: 'Phone call',
  in_person: 'In person',
};

/**
 * FR-PLT-08 / FR-CAN-13: a private iCalendar feed per person. Google Calendar, Outlook and Apple
 * Calendar subscribe to the link and refresh it, so rounds appear, move and disappear on their
 * own. One-way and read-only; no calendar account is connected.
 */
@Injectable()
export class CalendarFeedUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly interviews: InterviewsRepository,
    private readonly users: UserDirectory,
    private readonly candidates: CandidateDirectory,
    private readonly jobs: JobGate,
    private readonly clients: ClientDirectory,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
  ) {}

  async status(): Promise<CalendarFeedStatus> {
    const { userId } = RequestContext.requireActor();
    const row = await this.prisma.client.calendarFeed.findUnique({ where: { userId } });
    return {
      active: row !== null,
      createdAt: row?.createdAt.toISOString() ?? null,
      lastFetchedAt: row?.lastFetchedAt?.toISOString() ?? null,
    };
  }

  /** A new secret link; any older link stops working. */
  async create(): Promise<CalendarFeedCreated> {
    const { userId } = RequestContext.requireActor();
    const token = randomBytes(24).toString('base64url');
    await this.prisma.client.calendarFeed.upsert({
      where: { userId },
      create: { userId, tokenHash: hash(token) },
      update: { tokenHash: hash(token), createdAt: new Date(), lastFetchedAt: null },
    });
    await this.audit.record({
      action: 'calendar.feed.created',
      entityType: 'user',
      entityId: userId,
    });
    return { token };
  }

  async revoke(): Promise<void> {
    const { userId } = RequestContext.requireActor();
    await this.prisma.client.calendarFeed.deleteMany({ where: { userId } });
    await this.audit.record({
      action: 'calendar.feed.revoked',
      entityType: 'user',
      entityId: userId,
    });
  }

  /** The feed itself, for a calendar app holding the secret link. */
  async feed(token: string): Promise<string> {
    const tokenHash = hash(token);
    const limit = await this.limiter.hit('calendar_feed', tokenHash, 120, 3_600);
    if (!limit.allowed) {
      throw new AppError(CommonErrorCode.RATE_LIMITED, 'Too many requests', {
        status: HttpStatus.TOO_MANY_REQUESTS,
        details: { retryAfterSeconds: limit.retryAfterSeconds },
      });
    }
    const row = await this.prisma.client.calendarFeed.findUnique({ where: { tokenHash } });
    if (!row) throw notFound();
    const user = (await this.users.findMany([row.userId])).get(row.userId);
    if (!user || user.status !== 'active') throw notFound();
    await this.prisma.client.calendarFeed.update({
      where: { userId: row.userId },
      data: { lastFetchedAt: new Date() },
    });

    const orgId = await this.clients.platformOrgId();
    const since = new Date(Date.now() - 30 * 86_400_000);
    if (user.userType === 'candidate') {
      const candidateId = await this.candidates.idForUser(row.userId, user.orgId ?? orgId);
      const rows = candidateId
        ? await this.interviews.forCalendar(orgId, { candidateId }, since)
        : [];
      return calendarIcs('My interviews', await this.events(rows, 'candidate'));
    }
    const rows = await this.interviews.forCalendar(orgId, { userId: row.userId }, since);
    // Client users see only their own company's rounds.
    const visible = user.userType === 'client' ? await this.forClient(rows, user.orgId) : rows;
    return calendarIcs('Interviews', await this.events(visible, 'team'));
  }

  private async forClient(rows: CalendarRow[], clientOrgId: string | null): Promise<CalendarRow[]> {
    if (!clientOrgId) return [];
    const jobs = await this.jobs.many([...new Set(rows.map((r) => r.jobId))]);
    return rows.filter((r) => jobs.get(r.jobId)?.clientOrgId === clientOrgId);
  }

  private async events(
    rows: CalendarRow[],
    audience: 'candidate' | 'team',
  ): Promise<CalendarEvent[]> {
    const [jobs, cards] = await Promise.all([
      this.jobs.many([...new Set(rows.map((r) => r.jobId))]),
      audience === 'team'
        ? this.candidates.cards([...new Set(rows.map((r) => r.candidateId))])
        : Promise.resolve(new Map<string, { fullName: string | null }>()),
    ]);
    return rows
      .filter((r) => r.scheduledStart && r.scheduledEnd)
      .map((r) => {
        const job = jobs.get(r.jobId);
        const role = job?.title ?? 'a role';
        const title =
          audience === 'candidate'
            ? `Interview: ${role}${job?.publicCompany ? ` at ${job.publicCompany}` : ''} (round ${r.roundNo})`
            : `Interview: ${cards.get(r.candidateId)?.fullName ?? 'Candidate'}, ${role} (round ${r.roundNo})`;
        return {
          uid: `interview-${r.id}`,
          title,
          start: (r.scheduledStart as Date).toISOString(),
          end: (r.scheduledEnd as Date).toISOString(),
          location: r.mode === 'in_person' ? r.location : r.meetingLink,
          description: [r.title, MODE_LABEL[r.mode] ?? r.mode, r.meetingLink]
            .filter(Boolean)
            .join('\n'),
          cancelled: r.status === 'cancelled',
          sequence: r.version,
        };
      });
  }
}
