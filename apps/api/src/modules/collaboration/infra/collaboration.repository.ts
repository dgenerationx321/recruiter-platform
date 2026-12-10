import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** Tasks and comments, always scoped by the tenant org. */
@Injectable()
export class CollaborationRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  createTask(data: Prisma.TaskUncheckedCreateInput, db: DbClient = this.db) {
    return db.task.create({ data });
  }

  task(orgId: string, id: string) {
    return this.db.task.findFirst({ where: { orgId, id } });
  }

  tasks(orgId: string, where: Prisma.TaskWhereInput) {
    return this.db.task.findMany({
      where: { orgId, ...where },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'asc' }],
      take: 300,
    });
  }

  setTaskStatus(id: string, status: string) {
    return this.db.task.update({
      where: { id },
      data: { status, doneAt: status === 'done' ? new Date() : null },
    });
  }

  addComment(data: Prisma.CommentUncheckedCreateInput, db: DbClient = this.db) {
    return db.comment.create({ data });
  }

  comment(orgId: string, id: string) {
    return this.db.comment.findFirst({ where: { orgId, id, deletedAt: null } });
  }

  comments(orgId: string, subjectType: string, subjectId: string, sharedOnly: boolean) {
    return this.db.comment.findMany({
      where: {
        orgId,
        subjectType,
        subjectId,
        deletedAt: null,
        ...(sharedOnly ? { visibility: 'shared' } : {}),
      },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
  }

  deleteComment(id: string) {
    return this.db.comment.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
