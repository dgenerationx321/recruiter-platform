import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CommentItem,
  type CommentThread,
  type CommentVisibility,
  CommonErrorCode,
  type ListCommentsQuery,
  newId,
  type PersonRef,
  type PostCommentRequest,
} from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { ClientDirectory } from '../../organizations';
import { CollaborationRepository } from '../infra/collaboration.repository';
import { type Subject, Subjects } from './subjects.service';

type Side = 'team' | 'client';
type Row = NonNullable<Awaited<ReturnType<CollaborationRepository['comment']>>>;

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Comment not found', { status: HttpStatus.NOT_FOUND });

/**
 * FR-PLT-06, FR-CLI-11: comments with @mentions on applications, jobs and candidates. Internal
 * notes stay with our team; shared comments on a job or application form the thread with the
 * client (their account manager and our recruiters on one side, the client's people on the other).
 */
@Injectable()
export class CommentsUseCase {
  constructor(
    private readonly repository: CollaborationRepository,
    private readonly clients: ClientDirectory,
    private readonly subjects: Subjects,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async thread(query: ListCommentsQuery): Promise<CommentThread> {
    const { actor, side } = this.actor();
    const subject = await this.subject(side, query.subjectType, query.subjectId);
    const orgId = await this.clients.platformOrgId();
    const rows = await this.repository.comments(orgId, subject.type, subject.id, side === 'client');
    const mentionable = await this.mentionable(side, subject);
    return {
      comments: await this.items(rows, actor.userId),
      mentionable,
      canShare: subject.clientOrgId !== null,
    };
  }

  async post(input: PostCommentRequest): Promise<CommentThread> {
    const { actor, side } = this.actor();
    const subject = await this.subject(side, input.subject.type, input.subject.id);
    const visibility: CommentVisibility = side === 'client' ? 'shared' : input.visibility;
    if (visibility === 'shared' && !subject.clientOrgId) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Candidate notes stay internal', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'visibility', message: 'Candidate notes stay internal' }] },
      });
    }
    // Only people who can see the comment can be mentioned in it.
    const allowed = new Set(
      (await this.mentionable(side, subject))
        .filter((p) => visibility === 'shared' || !this.isClientPerson(p, subject))
        .map((p) => p.id),
    );
    const mentions = input.mentionIds.filter((id) => allowed.has(id));
    const orgId = await this.clients.platformOrgId();
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await this.repository.addComment(
        {
          id,
          orgId,
          subjectType: subject.type,
          subjectId: subject.id,
          clientOrgId: visibility === 'shared' ? subject.clientOrgId : null,
          visibility,
          body: input.body,
          mentions,
          authorId: actor.userId,
          authorType: side === 'client' ? 'client' : 'internal',
        },
        tx,
      );
      if (mentions.length > 0 || visibility === 'shared') {
        await this.outbox.enqueue(tx, {
          type: 'comment.posted',
          aggregateType: 'comment',
          aggregateId: id,
          payload: { v: 1, commentId: id },
        });
      }
    });
    return this.thread({ subjectType: subject.type, subjectId: subject.id });
  }

  async remove(id: string): Promise<void> {
    const { actor } = this.actor();
    const row = await this.repository.comment(await this.clients.platformOrgId(), id);
    if (!row || row.authorId !== actor.userId) throw notFound();
    await this.repository.deleteComment(id);
    await this.audit.record({
      action: 'collaboration.comment.deleted',
      entityType: 'comment',
      entityId: id,
      orgId: row.orgId,
    });
  }

  private clientPeople = new WeakMap<Subject, Set<string>>();

  private isClientPerson(p: PersonRef, subject: Subject): boolean {
    return this.clientPeople.get(subject)?.has(p.id) ?? false;
  }

  /** Who can be @mentioned: our team, plus (for client threads) the client's people. */
  private async mentionable(side: Side, subject: Subject): Promise<PersonRef[]> {
    const platformId = await this.clients.platformOrgId();
    const ref = (u: { id: string; fullName: string | null; email: string | null }): PersonRef => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
    });
    const clientUsers = subject.clientOrgId
      ? (await this.people.orgMembers(subject.clientOrgId)).filter((u) => u.userType === 'client')
      : [];
    this.clientPeople.set(subject, new Set(clientUsers.map((u) => u.id)));
    if (side === 'client') {
      const client = subject.clientOrgId ? await this.clients.find(subject.clientOrgId) : null;
      const manager = client?.accountManagerId
        ? [...(await this.people.findMany([client.accountManagerId])).values()]
        : [];
      return [...clientUsers, ...manager].map(ref);
    }
    const team = (await this.people.orgMembers(platformId)).filter(
      (u) => u.userType === 'internal',
    );
    return [...team, ...clientUsers].map(ref);
  }

  private async items(rows: Row[], viewerId: string): Promise<CommentItem[]> {
    const ids = rows.flatMap((r) => [r.authorId, ...this.mentionIds(r)]);
    const people = await this.people.findMany(ids);
    const person = (id: string): PersonRef | null => {
      const u = people.get(id);
      return u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
    };
    return rows.map((r) => ({
      id: r.id,
      body: r.body,
      visibility: r.visibility as CommentVisibility,
      author: person(r.authorId),
      authorSide: r.authorType === 'client' ? 'client' : 'team',
      mentions: this.mentionIds(r).flatMap((id) => {
        const p = person(id);
        return p ? [p] : [];
      }),
      createdAt: r.createdAt.toISOString(),
      can: { delete: r.authorId === viewerId },
    }));
  }

  private mentionIds(row: Row): string[] {
    return Array.isArray(row.mentions)
      ? row.mentions.filter((m): m is string => typeof m === 'string')
      : [];
  }

  private subject(side: Side, type: PostCommentRequest['subject']['type'], id: string) {
    return side === 'client' ? this.subjects.forClient(type, id) : this.subjects.forTeam(type, id);
  }

  private actor(): { actor: RequestActor; side: Side } {
    const actor = RequestContext.requireActor();
    if (actor.userType === 'internal') return { actor, side: 'team' };
    if (actor.userType === 'client' && actor.orgId) return { actor, side: 'client' };
    throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
      status: HttpStatus.FORBIDDEN,
    });
  }
}
