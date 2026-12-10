import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** Templates and outbound messages, always scoped by the tenant org. */
@Injectable()
export class CommunicationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  templates(orgId: string, filter: { channel?: string | undefined; includeArchived: boolean }) {
    return this.db.messageTemplate.findMany({
      where: {
        orgId,
        ...(filter.channel ? { channel: filter.channel } : {}),
        ...(filter.includeArchived ? {} : { isActive: true }),
      },
      orderBy: [{ isActive: 'desc' }, { channel: 'asc' }, { name: 'asc' }],
      take: 200,
    });
  }

  template(orgId: string, id: string) {
    return this.db.messageTemplate.findFirst({ where: { orgId, id } });
  }

  createTemplate(data: Prisma.MessageTemplateUncheckedCreateInput, db: DbClient = this.db) {
    return db.messageTemplate.create({ data });
  }

  updateTemplate(
    id: string,
    data: Prisma.MessageTemplateUncheckedUpdateInput,
    db: DbClient = this.db,
  ) {
    return db.messageTemplate.update({ where: { id }, data });
  }

  addMessages(rows: Prisma.MessageCreateManyInput[], db: DbClient) {
    return db.message.createMany({ data: rows });
  }

  forApplication(orgId: string, applicationId: string) {
    return this.db.message.findMany({
      where: { orgId, applicationId },
      include: { template: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  thread(orgId: string, applicationId: string) {
    return this.db.conversationMessage.findMany({
      where: { orgId, applicationId },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
  }

  post(data: Prisma.ConversationMessageUncheckedCreateInput, db: DbClient) {
    return db.conversationMessage.create({ data });
  }

  /** Marks what the other side wrote as read by this side. */
  async markRead(orgId: string, applicationId: string, writtenBy: 'candidate' | 'internal') {
    await this.db.conversationMessage.updateMany({
      where: { orgId, applicationId, authorType: writtenBy, readAt: null },
      data: { readAt: new Date() },
    });
  }

  findPost(orgId: string, id: string) {
    return this.db.conversationMessage.findFirst({ where: { orgId, id } });
  }

  /** Per application: the latest post and how many of our team's posts the candidate has not seen. */
  async summaries(orgId: string, applicationIds: string[]) {
    if (applicationIds.length === 0) return new Map();
    const [latest, unread] = await Promise.all([
      this.db.conversationMessage.findMany({
        where: { orgId, applicationId: { in: applicationIds } },
        orderBy: { createdAt: 'desc' },
        distinct: ['applicationId'],
        select: { applicationId: true, authorType: true, body: true, createdAt: true },
      }),
      this.db.conversationMessage.groupBy({
        by: ['applicationId'],
        where: {
          orgId,
          applicationId: { in: applicationIds },
          authorType: 'internal',
          readAt: null,
        },
        _count: { _all: true },
      }),
    ]);
    const counts = new Map(unread.map((u) => [u.applicationId, u._count._all]));
    return new Map(
      latest.map((l) => [
        l.applicationId,
        {
          authorType: l.authorType,
          body: l.body,
          at: l.createdAt,
          unread: counts.get(l.applicationId) ?? 0,
        },
      ]),
    );
  }
}
