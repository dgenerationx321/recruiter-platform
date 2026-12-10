import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  CommonErrorCode,
  type FileDownload,
  type InternalVoiceInterview,
  newId,
  type PublicVoiceInterview,
  type SendVoiceInterviewRequest,
  type TranscriptStatus,
  type VoiceAssessment,
  VOICE_LIMITS,
  type VoiceStatus,
} from '@recruit/contracts';
import { AppError, SecretBox } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { PrismaService } from '../../../infra/prisma.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { FileStore, type IncomingFile, isDownloadable } from '../../files';
import { type GateJob, JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { type ApplicationRow, ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const OPEN: VoiceStatus[] = ['sent', 'in_progress'];
const conflict = (code: string, message: string) =>
  new AppError(code, message, { status: HttpStatus.CONFLICT });
const closedLink = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'This link is not valid', {
    status: HttpStatus.NOT_FOUND,
  });

const WITH_ANSWERS = { answers: { orderBy: { questionNo: 'asc' } } } as const;

type VoiceRow = NonNullable<
  Awaited<ReturnType<PrismaService['client']['voiceInterview']['findFirst']>>
> & {
  answers: {
    id: string;
    questionNo: number;
    fileId: string;
    durationSec: number;
    transcript: string | null;
    transcriptStatus: string;
  }[];
};

function effectiveStatus(row: { status: string; expiresAt: Date }): VoiceStatus {
  const status = row.status as VoiceStatus;
  return OPEN.includes(status) && row.expiresAt <= new Date() ? 'expired' : status;
}

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? null;

/**
 * The asynchronous voice interview (docs/prd.md §6.1, v2+). A recruiter sends a few questions;
 * the candidate records an answer to each at a secret link; the worker transcribes the
 * recordings (when a speech service is set up) and writes an AI assessment. Recordings are
 * personal data: our team's listens are audited.
 */
@Injectable()
export class VoiceInterviewsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly applications: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly files: FileStore,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  // ── Our team ──

  async send(applicationId: string, input: SendVoiceInterviewRequest) {
    const actor = this.access.actor('internal');
    const { app } = await this.workable(applicationId);
    if (app.status !== 'active')
      throw conflict('VOICE_CLOSED_APPLICATION', 'This application is closed');
    const contact = await this.candidates.contact(app.candidateId);
    if (!contact?.email && !contact?.phone) {
      throw conflict('VOICE_NO_CONTACT', 'The candidate has no email or phone to send the link to');
    }
    const token = randomBytes(24).toString('base64url');
    const id = newId();
    await this.prisma.client.$transaction(async (tx) => {
      // One open interview per application: a new one replaces the old.
      await tx.voiceInterview.updateMany({
        where: { applicationId: app.id, status: { in: OPEN } },
        data: { status: 'cancelled' },
      });
      await tx.voiceInterview.create({
        data: {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          tokenHash: hash(token),
          tokenEnc: this.secretBox.encrypt(token),
          questions: input.questions,
          expiresAt: new Date(
            `${addDays(new Date().toISOString().slice(0, 10), VOICE_LIMITS.days)}T18:29:59.999Z`,
          ),
          createdBy: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: 'applications.voice_interview.sent',
          entityType: 'application',
          entityId: app.id,
          after: { questions: input.questions.length },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'voice.sent',
        aggregateType: 'voice_interview',
        aggregateId: id,
        payload: { v: 1, voiceInterviewId: id },
      });
    });
    return this.get(applicationId);
  }

  async get(applicationId: string): Promise<InternalVoiceInterview | null> {
    const { app } = await this.readable(applicationId);
    const row = (await this.prisma.client.voiceInterview.findFirst({
      where: { applicationId: app.id },
      orderBy: { createdAt: 'desc' },
      include: WITH_ANSWERS,
    })) as VoiceRow | null;
    if (!row) return null;
    const prompts = row.questions as string[];
    const refs = await this.files.refs(
      row.answers.map((a) => a.fileId),
      row.orgId,
    );
    return {
      id: row.id,
      status: effectiveStatus(row),
      sentAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      answers: prompts.map((prompt, i) => {
        const a = row.answers.find((x) => x.questionNo === i + 1);
        const file = a ? refs.get(a.fileId) : undefined;
        return {
          id: a?.id ?? '',
          no: i + 1,
          prompt,
          durationSec: a?.durationSec ?? null,
          transcript: a?.transcript ?? null,
          transcriptStatus: (a?.transcriptStatus as TranscriptStatus | undefined) ?? null,
          audioReady: file ? isDownloadable(file.scanStatus) : false,
        };
      }),
      assessment: (row.assessment as VoiceAssessment | null) ?? null,
      assessmentMode: (row.assessmentMode as 'ai' | 'rules' | null) ?? null,
    };
  }

  /** A short-lived link to one recording; every listen is audited. */
  async listen(applicationId: string, answerId: string): Promise<FileDownload> {
    const { app } = await this.readable(applicationId);
    const answer = await this.prisma.client.voiceAnswer.findFirst({
      where: { id: answerId, interview: { applicationId: app.id } },
    });
    if (!answer) throw ApplicationErrors.notFound();
    const link = await this.files.downloadLink(answer.fileId, app.orgId);
    await this.audit.record({
      action: 'applications.voice_answer.listened',
      entityType: 'application',
      entityId: app.id,
      after: { answerId, questionNo: answer.questionNo },
    });
    return link;
  }

  // ── The candidate, by the secret link ──

  async view(token: string): Promise<PublicVoiceInterview> {
    const row = await this.byToken(token);
    const app = await this.applications.find(row.orgId, row.applicationId);
    const job = app ? (await this.jobs.many([app.jobId])).get(app.jobId) : undefined;
    if (!app || !job) throw closedLink();
    const name =
      (await this.candidates.cards([app.candidateId])).get(app.candidateId)?.fullName ?? null;
    const done = new Set(row.answers.map((a) => a.questionNo));
    return {
      status: effectiveStatus(row),
      candidateFirstName: firstName(name),
      jobTitle: job.title,
      company: job.publicCompany,
      questions: (row.questions as string[]).map((prompt, i) => ({
        no: i + 1,
        prompt,
        answered: done.has(i + 1),
      })),
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  /** Saves (or replaces) the recording for one question. */
  async answer(
    token: string,
    questionNo: number,
    durationSec: number,
    file: IncomingFile | undefined,
  ): Promise<PublicVoiceInterview> {
    const tokenHash = hash(token);
    const limit = await this.limiter.hit('voice', tokenHash, 40, 3_600);
    if (!limit.allowed) {
      throw new AppError(CommonErrorCode.RATE_LIMITED, 'Too many recordings. Try again later.', {
        status: HttpStatus.TOO_MANY_REQUESTS,
        details: { retryAfterSeconds: limit.retryAfterSeconds },
      });
    }
    const row = await this.byToken(token);
    if (!OPEN.includes(effectiveStatus(row))) {
      throw conflict('VOICE_CLOSED', 'This interview is already finished or has expired');
    }
    if (questionNo < 1 || questionNo > (row.questions as string[]).length) {
      throw ApplicationErrors.notFound();
    }
    const uploaded = await this.files.uploadAudio(
      file,
      row.orgId,
      `voice/${row.id}`,
      VOICE_LIMITS.answerBytes,
    );
    const answerId = newId();
    await this.prisma.client.$transaction(async (tx) => {
      await this.files.record(uploaded, { type: 'voice_answer', id: answerId }, tx);
      await tx.voiceAnswer.deleteMany({ where: { voiceInterviewId: row.id, questionNo } });
      await tx.voiceAnswer.create({
        data: {
          id: answerId,
          voiceInterviewId: row.id,
          questionNo,
          fileId: uploaded.id,
          durationSec: Math.min(durationSec, VOICE_LIMITS.answerSeconds),
        },
      });
      await tx.voiceInterview.update({
        where: { id: row.id },
        data: { status: 'in_progress', startedAt: row.startedAt ?? new Date() },
      });
      await this.outbox.enqueue(tx, {
        type: 'voice.answer_uploaded',
        aggregateType: 'voice_answer',
        aggregateId: answerId,
        payload: { v: 1, answerId },
      });
    });
    return this.view(token);
  }

  async complete(token: string): Promise<PublicVoiceInterview> {
    const row = await this.byToken(token);
    if (!OPEN.includes(effectiveStatus(row))) {
      throw conflict('VOICE_CLOSED', 'This interview is already finished or has expired');
    }
    const count = (row.questions as string[]).length;
    if (row.answers.length < count) {
      throw conflict('VOICE_UNANSWERED', 'Record an answer to every question first');
    }
    await this.prisma.client.$transaction(async (tx) => {
      const { count: changed } = await tx.voiceInterview.updateMany({
        where: { id: row.id, status: { in: OPEN } },
        data: { status: 'completed', completedAt: new Date() },
      });
      if (changed !== 1) return;
      await this.audit.record(
        {
          action: 'applications.voice_interview.completed',
          entityType: 'application',
          entityId: row.applicationId,
          orgId: row.orgId,
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'voice.completed',
        aggregateType: 'voice_interview',
        aggregateId: row.id,
        payload: { v: 1, voiceInterviewId: row.id },
      });
    });
    return this.view(token);
  }

  private async byToken(token: string): Promise<VoiceRow> {
    const row = (await this.prisma.client.voiceInterview.findUnique({
      where: { tokenHash: hash(token) },
      include: WITH_ANSWERS,
    })) as VoiceRow | null;
    if (!row || row.status === 'cancelled') throw closedLink();
    return row;
  }

  private async readable(applicationId: string): Promise<{ app: ApplicationRow; job: GateJob }> {
    const orgId = await this.access.tenantId();
    const app = await this.applications.find(orgId, applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    return { app, job };
  }

  private async workable(applicationId: string) {
    const found = await this.readable(applicationId);
    if (!(await this.access.rights(found.job)).move) {
      throw ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot work on this job');
    }
    return found;
  }
}
