import { Injectable } from '@nestjs/common';
import { newId } from '@recruit/contracts';
import { PrismaService } from '../../../infra/infra.module';
import type { ApplicationContext, Recipient } from '../domain/notification-plan';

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
      applicationId: app.id,
      jobId: app.jobId,
      jobTitle: app.job.title,
      clientName: app.job.clientOrg.name,
      publicCompany: app.job.visibility === 'public' ? app.job.clientOrg.name : null,
      source: app.source,
      candidateName: c.fullName,
      candidate: { ...candidate, fullName: c.fullName },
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

  async consent(
    id: string,
  ): Promise<{ applicationId: string; requestedBy: string; status: string } | null> {
    return this.prisma.client.consent.findUnique({
      where: { id },
      select: { applicationId: true, requestedBy: true, status: true },
    });
  }

  async submission(id: string): Promise<{
    applicationId: string;
    clientOrgId: string;
    clientStatus: string;
    submittedBy: string;
    ownerRecruiterId: string | null;
  } | null> {
    const row = await this.prisma.client.submission.findUnique({
      where: { id },
      select: {
        applicationId: true,
        clientOrgId: true,
        clientStatus: true,
        submittedBy: true,
        application: { select: { ownerRecruiterId: true } },
      },
    });
    return row
      ? {
          applicationId: row.applicationId,
          clientOrgId: row.clientOrgId,
          clientStatus: row.clientStatus,
          submittedBy: row.submittedBy,
          ownerRecruiterId: row.application.ownerRecruiterId,
        }
      : null;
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
