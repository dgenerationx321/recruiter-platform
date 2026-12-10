import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type CreateTaskRequest,
  type ListTasksQuery,
  newId,
  type PersonRef,
  type SubjectType,
  type TaskItem,
  type TaskKind,
  type TaskStatus,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { UserDirectory } from '../../auth';
import { ClientDirectory } from '../../organizations';
import { CollaborationRepository } from '../infra/collaboration.repository';
import { Subjects } from './subjects.service';

type Row = NonNullable<Awaited<ReturnType<CollaborationRepository['task']>>>;

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Task not found', { status: HttpStatus.NOT_FOUND });

/**
 * FR-REC-15: tasks and reminders for our team. Anyone on the team can give themselves or a
 * colleague a task, optionally about an application, job or candidate they can see. The worker
 * reminds the assignee when it falls due.
 */
@Injectable()
export class TasksUseCase {
  constructor(
    private readonly repository: CollaborationRepository,
    private readonly clients: ClientDirectory,
    private readonly subjects: Subjects,
    private readonly people: UserDirectory,
    private readonly outbox: OutboxService,
  ) {}

  async create(input: CreateTaskRequest): Promise<TaskItem> {
    const actor = this.internal();
    const orgId = await this.clients.platformOrgId();
    const assigneeId = input.assigneeId ?? actor.userId;
    if (assigneeId !== actor.userId) {
      const person = (await this.people.findMany([assigneeId])).get(assigneeId);
      if (person?.userType !== 'internal' || person.status !== 'active') {
        throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Assign it to someone on the team', {
          status: HttpStatus.BAD_REQUEST,
          details: {
            issues: [{ path: 'assigneeId', message: 'Assign it to someone on the team' }],
          },
        });
      }
    }
    if (input.subject) await this.subjects.forTeam(input.subject.type, input.subject.id);
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await this.repository.createTask(
        {
          id,
          orgId,
          title: input.title,
          kind: input.kind,
          dueAt: new Date(input.dueAt),
          note: input.note,
          assigneeId,
          createdBy: actor.userId,
          subjectType: input.subject?.type ?? null,
          subjectId: input.subject?.id ?? null,
        },
        tx,
      );
      if (assigneeId !== actor.userId) {
        await this.outbox.enqueue(tx, {
          type: 'task.assigned',
          aggregateType: 'task',
          aggregateId: id,
          payload: { v: 1, taskId: id },
        });
      }
    });
    return this.one(orgId, id);
  }

  /** Colleagues a task can be given to. */
  async assignees(): Promise<PersonRef[]> {
    this.internal();
    const members = await this.people.orgMembers(await this.clients.platformOrgId());
    return members
      .filter((m) => m.userType === 'internal')
      .map((m) => ({ id: m.id, fullName: m.fullName, email: m.email }));
  }

  async list(query: ListTasksQuery): Promise<TaskItem[]> {
    const actor = this.internal();
    const orgId = await this.clients.platformOrgId();
    let where: Prisma.TaskWhereInput;
    if (query.scope === 'subject') {
      if (!query.subjectType || !query.subjectId) return [];
      await this.subjects.forTeam(query.subjectType, query.subjectId);
      where = { subjectType: query.subjectType, subjectId: query.subjectId };
    } else {
      where = query.scope === 'mine' ? { assigneeId: actor.userId } : { createdBy: actor.userId };
    }
    const rows = await this.repository.tasks(orgId, { ...where, status: query.status });
    return this.items(rows, actor.userId);
  }

  async setStatus(id: string, status: TaskStatus): Promise<TaskItem> {
    const actor = this.internal();
    const orgId = await this.clients.platformOrgId();
    const row = await this.repository.task(orgId, id);
    if (!row) throw notFound();
    const mine = row.assigneeId === actor.userId || row.createdBy === actor.userId;
    if (!mine) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'Only the assignee or creator can change it', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    await this.repository.setTaskStatus(id, status);
    return this.one(orgId, id);
  }

  private async one(orgId: string, id: string): Promise<TaskItem> {
    const row = await this.repository.task(orgId, id);
    if (!row) throw notFound();
    const [item] = await this.items([row], this.internal().userId);
    if (!item) throw notFound();
    return item;
  }

  private async items(rows: Row[], viewerId: string): Promise<TaskItem[]> {
    const now = Date.now();
    const [people, subjects] = await Promise.all([
      this.people.findMany(
        rows.flatMap((r) => [r.assigneeId, ...(r.createdBy ? [r.createdBy] : [])]),
      ),
      this.subjects.labels(
        rows.flatMap((r) =>
          r.subjectType && r.subjectId
            ? [{ type: r.subjectType as SubjectType, id: r.subjectId }]
            : [],
        ),
      ),
    ]);
    const person = (id: string | null): PersonRef | null => {
      const u = id ? people.get(id) : undefined;
      return u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
    };
    return rows.map((r) => {
      const subject =
        r.subjectType && r.subjectId ? subjects.get(`${r.subjectType}:${r.subjectId}`) : undefined;
      const status = r.status as TaskStatus;
      const mine = r.assigneeId === viewerId || r.createdBy === viewerId;
      return {
        id: r.id,
        title: r.title,
        kind: r.kind as TaskKind,
        status,
        dueAt: r.dueAt.toISOString(),
        overdue: status === 'open' && r.dueAt.getTime() < now,
        note: r.note,
        assignee: person(r.assigneeId),
        createdBy: person(r.createdBy),
        automatic: r.createdBy === null,
        subject: subject
          ? { type: subject.type, id: subject.id, label: subject.label, href: subject.href }
          : null,
        doneAt: r.doneAt?.toISOString() ?? null,
        can: {
          complete: mine && status === 'open',
          reopen: mine && status !== 'open',
          cancel: mine && status === 'open',
        },
      };
    });
  }

  private internal(): RequestActor {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'internal') {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return actor;
  }
}
