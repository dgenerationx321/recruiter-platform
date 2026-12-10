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
}
