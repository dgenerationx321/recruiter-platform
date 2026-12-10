import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type Conversation,
  type ConversationSummary,
  type FileDownload,
  newId,
  type PostMessageRequest,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { ApplicationDirectory } from '../../applications';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import { FileStore, type IncomingFile, type UploadedFile } from '../../files';
import { type GateJob, JobGate } from '../../jobs';
import { ClientDirectory } from '../../organizations';
import { CommunicationsRepository } from '../infra/communications.repository';

type Side = 'candidate' | 'internal';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Conversation not found', {
    status: HttpStatus.NOT_FOUND,
  });
const closed = () =>
  new AppError('CONVERSATION_CLOSED', 'This application is closed; messages are read-only', {
    status: HttpStatus.CONFLICT,
  });
const empty = () =>
  new AppError(CommonErrorCode.VALIDATION_FAILED, 'Write a message or attach a file', {
    status: HttpStatus.BAD_REQUEST,
    details: { issues: [{ path: 'body', message: 'Write a message or attach a file' }] },
  });

const OPEN = new Set(['active', 'on_hold']);

/**
 * FR-CAN-14: one conversation per application between the candidate and our team, with text
 * and document attachments (virus-scanned before download). Each side marks the other's posts
 * read when it opens the thread.
 */
@Injectable()
export class ConversationsUseCase {
  constructor(
    private readonly repository: CommunicationsRepository,
    private readonly clients: ClientDirectory,
    private readonly applications: ApplicationDirectory,
    private readonly candidates: CandidateDirectory,
    private readonly jobs: JobGate,
    private readonly people: UserDirectory,
    private readonly files: FileStore,
    private readonly outbox: OutboxService,
  ) {}

  // ── Candidate ──

  async mine(): Promise<ConversationSummary[]> {
    const me = await this.candidates.self();
    const apps = await this.applications.ofCandidate(me.id);
    const orgId = await this.clients.platformOrgId();
    const [jobs, summaries] = await Promise.all([
      this.jobs.many(apps.map((a) => a.jobId)),
      this.repository.summaries(
        orgId,
        apps.map((a) => a.id),
      ),
    ]);
    return apps
      .flatMap((a) => {
        const job = jobs.get(a.jobId);
        if (!job) return [];
        const s = summaries.get(a.id) as
          { authorType: string; body: string; at: Date; unread: number } | undefined;
        return [
          {
            applicationId: a.id,
            job: { title: job.title, company: job.publicCompany },
            lastMessage: s
              ? {
                  from: s.authorType === 'candidate' ? ('candidate' as const) : ('team' as const),
                  body: s.body,
                  at: s.at.toISOString(),
                }
              : null,
            unread: s?.unread ?? 0,
          },
        ];
      })
      .sort((x, y) => (y.lastMessage?.at ?? '').localeCompare(x.lastMessage?.at ?? ''));
  }

  async candidateThread(applicationId: string): Promise<Conversation> {
    const { app, job } = await this.asCandidate(applicationId);
    await this.repository.markRead(app.orgId, app.id, 'internal');
    return this.thread(app, job, 'candidate');
  }

  async candidatePost(
    applicationId: string,
    input: PostMessageRequest,
    file: IncomingFile | undefined,
  ): Promise<Conversation> {
    const { app, job } = await this.asCandidate(applicationId);
    await this.post(app, input, file, 'candidate');
    return this.thread(app, job, 'candidate');
  }

  async candidateDownload(messageId: string): Promise<FileDownload> {
    const orgId = await this.clients.platformOrgId();
    const post = await this.repository.findPost(orgId, messageId);
    if (!post?.fileId) throw notFound();
    await this.asCandidate(post.applicationId);
    return this.files.downloadLink(post.fileId, orgId);
  }

  // ── Our team ──

  async teamThread(applicationId: string): Promise<Conversation> {
    const { app, job } = await this.asTeam(applicationId, false);
    await this.repository.markRead(app.orgId, app.id, 'candidate');
    return this.thread(app, job, 'internal');
  }

  async teamPost(
    applicationId: string,
    input: PostMessageRequest,
    file: IncomingFile | undefined,
  ): Promise<Conversation> {
    const { app, job } = await this.asTeam(applicationId, true);
    await this.post(app, input, file, 'internal');
    return this.thread(app, job, 'internal');
  }

  async teamDownload(messageId: string): Promise<FileDownload> {
    const orgId = await this.clients.platformOrgId();
    const post = await this.repository.findPost(orgId, messageId);
    if (!post?.fileId) throw notFound();
    await this.asTeam(post.applicationId, false);
    return this.files.downloadLink(post.fileId, orgId);
  }

  // ── Shared ──

  private async post(
    app: AppRef,
    input: PostMessageRequest,
    file: IncomingFile | undefined,
    side: Side,
  ): Promise<void> {
    if (!OPEN.has(app.status)) throw closed();
    if (!input.body && !file) throw empty();
    const { userId } = RequestContext.requireActor();
    const id = newId();
    const uploaded: UploadedFile | null = file
      ? await this.files.uploadDocument(file, app.orgId, `conversations/${app.id}`)
      : null;
    await this.repository.transaction(async (tx) => {
      if (uploaded) {
        await this.files.record(uploaded, { type: 'conversation_message', id }, tx);
      }
      await this.repository.post(
        {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          candidateId: app.candidateId,
          authorId: userId,
          authorType: side,
          body: input.body,
          fileId: uploaded?.id ?? null,
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'conversation.posted',
        aggregateType: 'conversation_message',
        aggregateId: id,
        payload: { v: 1, messageId: id },
      });
    });
  }

  private async thread(app: AppRef, job: GateJob, reader: Side): Promise<Conversation> {
    const rows = await this.repository.thread(app.orgId, app.id);
    const [people, cards, files] = await Promise.all([
      this.people.findMany(rows.flatMap((r) => (r.authorType === 'internal' ? [r.authorId] : []))),
      this.candidates.cards([app.candidateId]),
      this.files.refs(
        rows.flatMap((r) => (r.fileId ? [r.fileId] : [])),
        app.orgId,
      ),
    ]);
    const candidateName = cards.get(app.candidateId)?.fullName ?? null;
    return {
      applicationId: app.id,
      job: { title: job.title, company: job.publicCompany },
      candidate: { id: app.candidateId, fullName: candidateName },
      messages: rows.map((r) => {
        const file = r.fileId ? files.get(r.fileId) : undefined;
        return {
          id: r.id,
          from: r.authorType === 'candidate' ? 'candidate' : 'team',
          author:
            r.authorType === 'candidate'
              ? candidateName
              : (people.get(r.authorId)?.fullName ?? 'Recruiter'),
          body: r.body,
          attachment: file
            ? { name: file.originalName, size: file.size, scanStatus: file.scanStatus }
            : null,
          createdAt: r.createdAt.toISOString(),
          // A post is "read" once the other side has opened the thread.
          read: r.authorType !== reader ? true : r.readAt !== null,
        };
      }),
      canPost: OPEN.has(app.status),
    };
  }

  private async asCandidate(applicationId: string): Promise<{ app: AppRef; job: GateJob }> {
    const me = await this.candidates.self();
    const app = await this.applications.find(applicationId);
    if (!app || app.candidateId !== me.id) throw notFound();
    const job = (await this.jobs.many([app.jobId])).get(app.jobId);
    if (!job) throw notFound();
    return { app, job };
  }

  private async asTeam(
    applicationId: string,
    write: boolean,
  ): Promise<{ app: AppRef; job: GateJob }> {
    const app = await this.applications.find(applicationId);
    if (!app) throw notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw notFound();
      });
    if (write && !(await this.jobs.allows(job, 'communications.message.send'))) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'You cannot message candidates on this job', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return { app, job };
  }
}

type AppRef = NonNullable<Awaited<ReturnType<ApplicationDirectory['find']>>>;
