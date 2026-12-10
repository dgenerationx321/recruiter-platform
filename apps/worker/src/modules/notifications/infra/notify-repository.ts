import { Injectable } from '@nestjs/common';
import { newId } from '@recruit/contracts';
import { PrismaService } from '../../../infra/infra.module';
import type {
  ApplicationContext,
  ClientDigest,
  InterviewContext,
  Recipient,
} from '../domain/notification-plan';

type TaskRow = {
  id: string;
  orgId: string;
  title: string;
  status: string;
  dueAt: Date;
  assigneeId: string;
  createdBy: string | null;
  subjectType: string | null;
  subjectId: string | null;
};

type CommentRow = {
  id: string;
  subjectType: string;
  subjectId: string;
  clientOrgId: string | null;
  visibility: string;
  body: string;
  mentions: unknown;
  authorId: string;
  authorType: string;
};

type UserRow = {
  id: string;
  email: string | null;
  fullName: string | null;
  userType: string;
  status: string;
};

const recipient = (u: UserRow): Recipient | null =>
  u.status === 'active'
    ? {
        userId: u.id,
        email: u.email,
        fullName: u.fullName,
        portal:
          u.userType === 'client'
            ? 'client'
            : u.userType === 'candidate'
              ? 'candidate'
              : 'internal',
      }
    : null;

const USER = { id: true, email: true, fullName: true, userType: true, status: true } as const;

/** What notifications read: who is involved in an application, and the in-app rows. */
@Injectable()
export class NotifyRepository {
  constructor(private readonly prisma: PrismaService) {}

  async application(applicationId: string): Promise<ApplicationContext | null> {
    const app = await this.prisma.client.application.findUnique({
      where: { id: applicationId },
      include: {
        job: {
          include: {
            clientOrg: { select: { name: true } },
            assignments: {
              where: { role: { in: ['recruiter', 'lead'] } },
              include: { user: { select: USER } },
            },
          },
        },
        candidate: { include: { user: { select: USER } } },
      },
    });
    if (!app) return null;
    const c = app.candidate;
    const candidate: Recipient = c.user
      ? (recipient(c.user) ?? {
          userId: null,
          email: c.email,
          fullName: c.fullName,
          portal: 'candidate',
        })
      : { userId: null, email: c.email, fullName: c.fullName, portal: 'candidate' };
    return {
      candidatePhone: c.phone,
      applicationId: app.id,
      jobId: app.jobId,
      jobTitle: app.job.title,
      clientName: app.job.clientOrg.name,
      publicCompany: app.job.visibility === 'public' ? app.job.clientOrg.name : null,
      source: app.source,
      candidateName: c.fullName,
      candidate: { ...candidate, fullName: c.fullName, phone: c.phone },
      recruiters: app.job.assignments.flatMap((a) => {
        const r = recipient(a.user);
        return r ? [r] : [];
      }),
    };
  }

  async users(ids: string[]): Promise<Recipient[]> {
    const rows = await this.prisma.client.user.findMany({
      where: { id: { in: ids } },
      select: USER,
    });
    return rows.flatMap((u) => {
      const r = recipient(u);
      return r ? [r] : [];
    });
  }

  /** Client users who review submissions for the client. */
  async clientReviewers(clientOrgId: string): Promise<Recipient[]> {
    const rows = await this.prisma.client.user.findMany({
      where: {
        orgId: clientOrgId,
        userType: 'client',
        status: 'active',
        roles: { some: { role: { key: { in: ['client_admin', 'hiring_manager'] } } } },
      },
      select: USER,
    });
    return rows.flatMap((u) => {
      const r = recipient(u);
      return r ? [r] : [];
    });
  }

  /** Issued invoices past due that have fewer reminders than their lateness calls for. */
  async overdueInvoices(
    today: Date,
    limit: number,
  ): Promise<
    Array<{
      id: string;
      invoiceNo: string | null;
      clientOrgId: string;
      clientName: string;
      dueDate: Date | null;
      balancePaise: number;
      reminderStage: number;
    }>
  > {
    const rows = await this.prisma.client.invoice.findMany({
      where: {
        status: { in: ['issued', 'partially_paid'] },
        dueDate: { lt: today },
        reminderStage: { lt: 3 },
      },
      orderBy: { dueDate: 'asc' },
      take: limit,
    });
    const clients = await this.prisma.client.organization.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.clientOrgId))] } },
      select: { id: true, name: true },
    });
    const names = new Map(clients.map((c) => [c.id, c.name]));
    return rows.map((r) => ({
      id: r.id,
      invoiceNo: r.invoiceNo,
      clientOrgId: r.clientOrgId,
      clientName: names.get(r.clientOrgId) ?? 'Client',
      dueDate: r.dueDate,
      balancePaise: Math.max(
        0,
        Number(r.totalPaise) - Number(r.paidPaise) - Number(r.creditedPaise),
      ),
      reminderStage: r.reminderStage,
    }));
  }

  /** Moves an invoice to its next reminder stage once, however many workers sweep. */
  async claimInvoiceReminder(id: string, from: number, to: number): Promise<boolean> {
    const { count } = await this.prisma.client.invoice.updateMany({
      where: { id, reminderStage: from },
      data: { reminderStage: to },
    });
    return count === 1;
  }

  /** Active clients whose digest has not gone out on `day` (an IST date at UTC midnight). */
  async digestClients(day: Date, limit: number): Promise<{ id: string; digestOn: Date | null }[]> {
    return this.prisma.client.organization.findMany({
      where: {
        type: 'client',
        status: 'active',
        deletedAt: null,
        OR: [{ digestOn: null }, { digestOn: { lt: day } }],
      },
      select: { id: true, digestOn: true },
      orderBy: { id: 'asc' },
      take: limit,
    });
  }

  /** Marks today's digest as taken, once, however many workers sweep. */
  async claimDigest(orgId: string, from: Date | null, day: Date): Promise<boolean> {
    const { count } = await this.prisma.client.organization.updateMany({
      where: { id: orgId, digestOn: from },
      data: { digestOn: day },
    });
    return count === 1;
  }

  /**
   * What a client's digest says (FR-CLI-14): profiles awaiting a decision by job, today's
   * interviews, and rounds that ended without a panelist's scorecard (last 14 days).
   */
  async clientDigest(
    clientOrgId: string,
    now: Date,
    dayStart: Date,
    dayEnd: Date,
  ): Promise<ClientDigest> {
    const [pending, interviewsToday, ended] = await Promise.all([
      this.prisma.client.submission.findMany({
        where: { clientOrgId, clientStatus: { in: ['pending', 'info_requested'] } },
        select: { jobId: true, createdAt: true },
      }),
      this.prisma.client.interview.count({
        where: {
          clientOrgId,
          status: 'scheduled',
          scheduledStart: { gte: dayStart, lt: dayEnd },
        },
      }),
      this.prisma.client.interview.findMany({
        where: {
          clientOrgId,
          status: { in: ['scheduled', 'completed'] },
          scheduledEnd: { lt: now, gte: new Date(now.getTime() - 14 * 86_400_000) },
        },
        select: {
          id: true,
          roundNo: true,
          title: true,
          candidateId: true,
          participants: { select: { userId: true } },
          feedback: { select: { userId: true } },
        },
        take: 200,
      }),
    ]);
    const byJob = new Map<string, { count: number; oldest: Date }>();
    for (const p of pending) {
      const row = byJob.get(p.jobId);
      if (!row) byJob.set(p.jobId, { count: 1, oldest: p.createdAt });
      else {
        row.count += 1;
        if (p.createdAt < row.oldest) row.oldest = p.createdAt;
      }
    }
    const [jobs, candidates] = await Promise.all([
      this.prisma.client.job.findMany({
        where: { id: { in: [...byJob.keys()] } },
        select: { id: true, title: true },
      }),
      this.prisma.client.candidate.findMany({
        where: { id: { in: [...new Set(ended.map((i) => i.candidateId))] } },
        select: { id: true, fullName: true },
      }),
    ]);
    const titles = new Map(jobs.map((j) => [j.id, j.title]));
    const names = new Map(candidates.map((c) => [c.id, c.fullName]));
    const scorecardsOwed: ClientDigest['scorecardsOwed'] = new Map();
    for (const i of ended) {
      const sent = new Set(i.feedback.map((f) => f.userId));
      for (const { userId } of i.participants) {
        if (sent.has(userId)) continue;
        const list = scorecardsOwed.get(userId) ?? [];
        list.push({
          interviewId: i.id,
          label: `${names.get(i.candidateId) ?? 'Candidate'}, round ${i.roundNo} (${i.title})`,
        });
        scorecardsOwed.set(userId, list);
      }
    }
    return {
      waiting: [...byJob.entries()]
        .map(([jobId, r]) => ({
          jobId,
          title: titles.get(jobId) ?? 'A job',
          count: r.count,
          oldestDays: Math.max(0, Math.floor((now.getTime() - r.oldest.getTime()) / 86_400_000)),
        }))
        .sort((a, b) => b.count - a.count || b.oldestDays - a.oldestDays),
      interviewsToday,
      scorecardsOwed,
    };
  }

  /** Active staff holding any of these roles (e.g. finance). */
  async staffWithRoles(roleKeys: string[]): Promise<Recipient[]> {
    const rows = await this.prisma.client.user.findMany({
      where: {
        userType: 'internal',
        status: 'active',
        roles: { some: { role: { key: { in: roleKeys } } } },
      },
      select: USER,
    });
    return rows.flatMap((u) => {
      const r = recipient(u);
      return r ? [r] : [];
    });
  }

  /** The client's admins, who see invoices in their portal (FR-CLI-13). */
  async clientAdmins(clientOrgId: string): Promise<Recipient[]> {
    const rows = await this.prisma.client.user.findMany({
      where: {
        orgId: clientOrgId,
        userType: 'client',
        status: 'active',
        roles: { some: { role: { key: 'client_admin' } } },
      },
      select: USER,
    });
    return rows.flatMap((u) => {
      const r = recipient(u);
      return r ? [r] : [];
    });
  }

  /** A pre-screen with what its messages need. */
  async voiceInterview(id: string): Promise<{
    applicationId: string;
    tokenEnc: string;
    status: string;
    createdBy: string;
    ownerRecruiterId: string | null;
  } | null> {
    const row = await this.prisma.client.voiceInterview.findUnique({ where: { id } });
    if (!row) return null;
    const app = await this.prisma.client.application.findUnique({
      where: { id: row.applicationId },
      select: { ownerRecruiterId: true },
    });
    return {
      applicationId: row.applicationId,
      tokenEnc: row.tokenEnc,
      status: row.status,
      createdBy: row.createdBy,
      ownerRecruiterId: app?.ownerRecruiterId ?? null,
    };
  }

  async preScreen(id: string): Promise<{
    applicationId: string;
    tokenEnc: string;
    status: string;
    createdBy: string;
    ownerRecruiterId: string | null;
    knockoutFailed: boolean;
  } | null> {
    const row = await this.prisma.client.preScreen.findUnique({ where: { id } });
    if (!row) return null;
    const app = await this.prisma.client.application.findUnique({
      where: { id: row.applicationId },
      select: { ownerRecruiterId: true, knockoutFailed: true },
    });
    return {
      applicationId: row.applicationId,
      tokenEnc: row.tokenEnc,
      status: row.status,
      createdBy: row.createdBy,
      ownerRecruiterId: app?.ownerRecruiterId ?? null,
      knockoutFailed: app?.knockoutFailed ?? false,
    };
  }

  async consent(
    id: string,
  ): Promise<{ applicationId: string; requestedBy: string; status: string } | null> {
    return this.prisma.client.consent.findUnique({
      where: { id },
      select: { applicationId: true, requestedBy: true, status: true },
    });
  }

  async submission(id: string): Promise<{
    orgId: string;
    clientFeedback: string | null;
    applicationId: string;
    clientOrgId: string;
    clientStatus: string;
    submittedBy: string;
    ownerRecruiterId: string | null;
  } | null> {
    const row = await this.prisma.client.submission.findUnique({
      where: { id },
      select: {
        orgId: true,
        clientFeedback: true,
        applicationId: true,
        clientOrgId: true,
        clientStatus: true,
        submittedBy: true,
        application: { select: { ownerRecruiterId: true } },
      },
    });
    return row
      ? {
          orgId: row.orgId,
          clientFeedback: row.clientFeedback,
          applicationId: row.applicationId,
          clientOrgId: row.clientOrgId,
          clientStatus: row.clientStatus,
          submittedBy: row.submittedBy,
          ownerRecruiterId: row.application.ownerRecruiterId,
        }
      : null;
  }

  /** A round with who set it up and who sits on its panel. */
  async interview(id: string): Promise<
    | (InterviewContext & {
        applicationId: string;
        createdBy: string;
        panelIds: string[];
      })
    | null
  > {
    const row = await this.prisma.client.interview.findUnique({
      where: { id },
      include: { participants: { select: { userId: true } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      applicationId: row.applicationId,
      roundNo: row.roundNo,
      title: row.title,
      mode: row.mode,
      status: row.status,
      start: row.scheduledStart,
      location: row.location,
      meetingLink: row.meetingLink,
      slotCount: Array.isArray(row.proposedSlots) ? row.proposedSlots.length : 0,
      rescheduleNote: row.rescheduleNote,
      createdBy: row.createdBy,
      panelIds: row.participants.map((p) => p.userId),
    };
  }

  async offer(id: string): Promise<{
    applicationId: string;
    clientOrgId: string;
    status: string;
    offeredCtcPaise: number;
    expectedJoiningDate: string | null;
    createdBy: string;
  } | null> {
    const row = await this.prisma.client.offer.findUnique({ where: { id } });
    return row
      ? {
          applicationId: row.applicationId,
          clientOrgId: row.clientOrgId,
          status: row.status,
          offeredCtcPaise: Number(row.offeredCtcPaise),
          expectedJoiningDate: row.expectedJoiningDate?.toISOString().slice(0, 10) ?? null,
          createdBy: row.createdBy,
        }
      : null;
  }

  async joining(id: string): Promise<{
    applicationId: string;
    clientOrgId: string;
    status: string;
    joinedOn: string | null;
    guaranteeEndsOn: string | null;
    accountManagerId: string | null;
  } | null> {
    const row = await this.prisma.client.joining.findUnique({ where: { id } });
    if (!row) return null;
    const org = await this.prisma.client.organization.findUnique({
      where: { id: row.clientOrgId },
      select: { accountManagerId: true },
    });
    return {
      applicationId: row.applicationId,
      clientOrgId: row.clientOrgId,
      status: row.status,
      joinedOn: row.joinedOn?.toISOString().slice(0, 10) ?? null,
      guaranteeEndsOn: row.replacementDueBy?.toISOString().slice(0, 10) ?? null,
      accountManagerId: org?.accountManagerId ?? null,
    };
  }

  async conversationPost(id: string): Promise<{
    applicationId: string;
    authorType: string;
    authorId: string;
    body: string;
    ownerRecruiterId: string | null;
  } | null> {
    const row = await this.prisma.client.conversationMessage.findUnique({ where: { id } });
    if (!row) return null;
    const app = await this.prisma.client.application.findUnique({
      where: { id: row.applicationId },
      select: { ownerRecruiterId: true },
    });
    return {
      applicationId: row.applicationId,
      authorType: row.authorType,
      authorId: row.authorId,
      body: row.body,
      ownerRecruiterId: app?.ownerRecruiterId ?? null,
    };
  }

  // ── Tasks, reminders and comments (FR-REC-15, FR-PLT-06) ──

  dueTasks(now: Date, limit: number): Promise<TaskRow[]> {
    return this.prisma.client.task.findMany({
      where: { status: 'open', remindedAt: null, dueAt: { lte: now } },
      orderBy: { dueAt: 'asc' },
      take: limit,
    });
  }

  task(id: string): Promise<TaskRow | null> {
    return this.prisma.client.task.findUnique({ where: { id } });
  }

  /** Takes a task's reminder; false when another worker already sent it. */
  async claimTaskReminder(id: string): Promise<boolean> {
    const { count } = await this.prisma.client.task.updateMany({
      where: { id, remindedAt: null },
      data: { remindedAt: new Date() },
    });
    return count === 1;
  }

  /** Scheduled interviews starting before `until` that have not been reminded. */
  async upcomingInterviews(now: Date, until: Date, limit: number): Promise<string[]> {
    const rows = await this.prisma.client.interview.findMany({
      where: {
        status: 'scheduled',
        reminderSentAt: null,
        scheduledStart: { gt: now, lte: until },
      },
      select: { id: true },
      take: limit,
    });
    return rows.map((r) => r.id);
  }

  async claimInterviewReminder(id: string): Promise<boolean> {
    const { count } = await this.prisma.client.interview.updateMany({
      where: { id, reminderSentAt: null },
      data: { reminderSentAt: new Date() },
    });
    return count === 1;
  }

  /** Alerts whose period has passed since they last ran (FR-CAN-10). */
  dueAlerts(
    now: Date,
    limit: number,
  ): Promise<
    { id: string; userId: string; criteria: unknown; frequency: string; lastSentAt: Date | null }[]
  > {
    const day = 86_400_000;
    return this.prisma.client.jobAlert.findMany({
      where: {
        OR: [
          { frequency: 'daily', lastSentAt: { lte: new Date(now.getTime() - day) } },
          { frequency: 'weekly', lastSentAt: { lte: new Date(now.getTime() - 7 * day) } },
          { lastSentAt: null },
        ],
      },
      take: limit,
    });
  }

  /** Moves an alert's window forward; false when another worker already ran it. */
  async claimAlert(id: string, seen: Date | null, now: Date): Promise<boolean> {
    const { count } = await this.prisma.client.jobAlert.updateMany({
      where: { id, lastSentAt: seen },
      data: { lastSentAt: now },
    });
    return count === 1;
  }

  /** Board jobs published since `since` that match an alert, newest first. */
  alertJobs(
    criteria: {
      q: string;
      location: string;
      workMode: string[];
      type: string[];
      exp: number | null;
    },
    since: Date,
    now: Date,
    limit: number,
  ): Promise<
    { id: string; slug: string; title: string; locations: { location: { name: string } }[] }[]
  > {
    const words = criteria.q
      .split(/\s+/)
      .filter((w) => w.length > 1)
      .slice(0, 6);
    return this.prisma.client.job.findMany({
      where: {
        deletedAt: null,
        status: 'live',
        visibility: { in: ['public', 'confidential'] },
        publishedAt: { gt: since, lte: now },
        OR: [{ closesAt: null }, { closesAt: { gt: now } }],
        AND: [
          ...words.map((w) => ({
            OR: [{ title: { contains: w } }, { description: { contains: w } }],
          })),
          ...(criteria.location
            ? [{ locations: { some: { location: { name: { contains: criteria.location } } } } }]
            : []),
          ...(criteria.workMode.length ? [{ workMode: { in: criteria.workMode } }] : []),
          ...(criteria.type.length ? [{ employmentType: { in: criteria.type } }] : []),
          ...(criteria.exp !== null
            ? [
                { minExpMonths: { lte: criteria.exp * 12 } },
                { maxExpMonths: { gte: criteria.exp * 12 } },
              ]
            : []),
        ],
      },
      select: {
        id: true,
        slug: true,
        title: true,
        locations: { select: { location: { select: { name: true } } }, take: 2 },
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });
  }

  /** A system task, once per source (a retried event creates nothing new). */
  async createSystemTask(data: {
    id: string;
    orgId: string;
    title: string;
    kind: string;
    dueAt: Date;
    assigneeId: string;
    subjectType: string;
    subjectId: string;
    sourceKey: string;
    note: string | null;
  }): Promise<void> {
    await this.prisma.client.task.createMany({ data: [data], skipDuplicates: true });
  }

  comment(id: string): Promise<CommentRow | null> {
    return this.prisma.client.comment.findUnique({ where: { id } });
  }

  /** A readable name for what a task or comment is about, and where it lives in each portal. */
  async subject(
    type: string,
    id: string,
  ): Promise<{ label: string; internal: string; client: string; jobId: string | null } | null> {
    if (type === 'application') {
      const app = await this.prisma.client.application.findUnique({
        where: { id },
        select: {
          jobId: true,
          job: { select: { title: true } },
          candidate: { select: { fullName: true } },
        },
      });
      return app
        ? {
            label: `${app.candidate.fullName ?? 'a candidate'} (${app.job.title})`,
            internal: `/jobs/${app.jobId}/pipeline?open=${id}`,
            client: `/jobs/${app.jobId}/candidates`,
            jobId: app.jobId,
          }
        : null;
    }
    if (type === 'job') {
      const job = await this.prisma.client.job.findUnique({
        where: { id },
        select: { title: true },
      });
      return job
        ? { label: job.title, internal: `/jobs/${id}`, client: `/jobs/${id}`, jobId: id }
        : null;
    }
    const c = await this.prisma.client.candidate.findUnique({
      where: { id },
      select: { fullName: true },
    });
    return c
      ? {
          label: c.fullName ?? 'a candidate',
          internal: `/candidates/${id}`,
          client: '/',
          jobId: null,
        }
      : null;
  }

  /** Our people on a job (recruiters and leads) and its client's account manager. */
  async jobTeam(jobId: string): Promise<Recipient[]> {
    const job = await this.prisma.client.job.findUnique({
      where: { id: jobId },
      select: {
        assignments: { where: { role: { in: ['recruiter', 'lead'] } }, select: { userId: true } },
        clientOrg: { select: { accountManagerId: true } },
      },
    });
    if (!job) return [];
    return this.users([
      ...job.assignments.map((a) => a.userId),
      ...(job.clientOrg.accountManagerId ? [job.clientOrg.accountManagerId] : []),
    ]);
  }

  async feedback(id: string): Promise<{ userId: string; recommendation: string } | null> {
    return this.prisma.client.interviewFeedback.findUnique({
      where: { id },
      select: { userId: true, recommendation: true },
    });
  }

  message(id: string): Promise<{
    id: string;
    channel: string;
    status: string;
    toAddress: string | null;
    subject: string | null;
    body: string;
  } | null> {
    return this.prisma.client.message.findUnique({
      where: { id },
      select: { id: true, channel: true, status: true, toAddress: true, subject: true, body: true },
    });
  }

  /** Moves a queued message to sending; false when another attempt already took it. */
  async claimMessage(id: string): Promise<boolean> {
    const { count } = await this.prisma.client.message.updateMany({
      where: { id, status: 'queued' },
      data: { status: 'sent', sentAt: new Date() },
    });
    return count === 1;
  }

  async messageSent(id: string, providerMessageId: string): Promise<void> {
    await this.prisma.client.message.update({
      where: { id },
      data: { providerMessageId: providerMessageId.slice(0, 191) },
    });
  }

  async messageFailed(id: string, error: string): Promise<void> {
    await this.prisma.client.message.update({
      where: { id },
      data: { status: 'failed', error },
    });
  }

  /** Channels each user chose (FR-CAN-09); users who never chose get the defaults. */
  async preferences(
    userIds: string[],
  ): Promise<Map<string, { email: boolean; whatsapp: boolean; sms: boolean }>> {
    const rows = userIds.length
      ? await this.prisma.client.notificationPreference.findMany({
          where: { userId: { in: userIds } },
        })
      : [];
    return new Map(
      rows.map((r) => [r.userId, { email: r.email, whatsapp: r.whatsapp, sms: r.sms }]),
    );
  }

  /**
   * Stores one in-app notification; false when this event already notified this user, so a
   * retried job sends nothing twice.
   */
  async add(row: {
    userId: string;
    kind: string;
    title: string;
    body: string | null;
    link: string;
    dedupeKey: string;
  }) {
    const { count } = await this.prisma.client.notification.createMany({
      data: [{ id: newId(), ...row }],
      skipDuplicates: true,
    });
    return count === 1;
  }
}
