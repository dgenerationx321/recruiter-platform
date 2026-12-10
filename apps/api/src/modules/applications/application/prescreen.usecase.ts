import { createHash, randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  addDays,
  CommonErrorCode,
  type InternalPreScreen,
  newId,
  PRESCREEN_DAYS,
  type PreScreenAnswerRequest,
  preScreenCopy,
  type PreScreenStatus,
  type PreScreenSummary,
  type PublicPreScreen,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AppError, SecretBox } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { type GateJob, type GateQuestion, JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { checkOne } from '../domain/screening-answers';
import { type ApplicationRow, ApplicationsRepository } from '../infra/applications.repository';
import { type PreScreenRow, PreScreensRepository } from '../infra/prescreens.repository';
import { ApplicationAccess } from './application-access.service';

const hash = (token: string) => createHash('sha256').update(token).digest('hex');
const OPEN: PreScreenStatus[] = ['sent', 'in_progress'];
const conflict = (code: string, message: string) =>
  new AppError(code, message, { status: HttpStatus.CONFLICT });
const closedLink = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'This link is not valid', {
    status: HttpStatus.NOT_FOUND,
  });

/** The candidate's answers so far, by question id. */
function answered(row: PreScreenRow): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of row.turns) {
    if (t.role === 'candidate' && t.questionId !== null) {
      out.set(t.questionId.toString(), t.text === preScreenCopy.skipped ? '' : t.text);
    }
  }
  return out;
}

const nextQuestion = (questions: GateQuestion[], done: Map<string, string>) =>
  questions.find((q) => !done.has(q.id)) ?? null;

/**
 * The v2 pre-screen chatbot (docs/prd.md §6.3). A recruiter sends a sourced candidate a link;
 * the candidate answers the job's screening questions one at a time in a chat; answers land on
 * the application like an applicant's would. The bot is rules-only; the worker writes an AI
 * summary for the recruiter afterwards.
 */
@Injectable()
export class PreScreenUseCase {
  constructor(
    private readonly repository: PreScreensRepository,
    private readonly applications: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async send(applicationId: string): Promise<InternalPreScreen> {
    const actor = this.access.actor('internal');
    const { app, job } = await this.workable(applicationId);
    if (app.status !== 'active')
      throw conflict('PRESCREEN_CLOSED_APPLICATION', 'This application is closed');
    if (job.questions.length === 0) {
      throw conflict('PRESCREEN_NO_QUESTIONS', 'Add screening questions to the job first');
    }
    const contact = await this.candidates.contact(app.candidateId);
    if (!contact?.email && !contact?.phone) {
      throw conflict(
        'PRESCREEN_NO_CONTACT',
        'The candidate has no email or phone to send the link to',
      );
    }
    const first = job.questions[0] as GateQuestion;
    const name =
      (await this.candidates.cards([app.candidateId])).get(app.candidateId)?.fullName ?? null;
    const token = randomBytes(24).toString('base64url');
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await this.repository.closeOpen(app.id, tx);
      await tx.preScreen.create({
        data: {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          tokenHash: hash(token),
          tokenEnc: this.secretBox.encrypt(token),
          expiresAt: new Date(
            `${addDays(new Date().toISOString().slice(0, 10), PRESCREEN_DAYS)}T18:29:59.999Z`,
          ),
          createdBy: actor.userId,
          turns: {
            create: [
              {
                role: 'bot',
                text: preScreenCopy.greeting(firstName(name), job.title, job.publicCompany),
              },
              { role: 'bot', questionId: BigInt(first.id), text: preScreenCopy.question(first) },
            ],
          },
        },
      });
      await this.audit.record(
        {
          action: 'applications.prescreen.sent',
          entityType: 'application',
          entityId: app.id,
          actorId: actor.userId,
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'prescreen.sent',
        aggregateType: 'pre_screen',
        aggregateId: id,
        payload: { v: 1, preScreenId: id },
      });
    });
    return (await this.get(applicationId)) as InternalPreScreen;
  }

  async get(applicationId: string): Promise<InternalPreScreen | null> {
    const { app, job } = await this.readable(applicationId);
    const row = await this.repository.latest(app.id);
    if (!row) return null;
    const done = answered(row);
    const answers = job.questions
      .filter((q) => done.has(q.id))
      .map((q) => {
        const answer = done.get(q.id) ?? '';
        return { prompt: q.prompt, answer, passed: answer ? checkOne(q, answer).passed : null };
      });
    const summary = row.summary as PreScreenSummary | null;
    return {
      id: row.id,
      status: effectiveStatus(row),
      sentAt: row.createdAt.toISOString(),
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt.toISOString(),
      transcript: row.turns.map((t) => ({
        role: t.role as 'bot' | 'candidate',
        text: t.text,
        at: t.createdAt.toISOString(),
      })),
      answers,
      knockoutFailed: answers.some((a) => a.passed === false),
      summary,
      summaryMode: (row.summaryMode as 'ai' | 'rules' | null) ?? null,
    };
  }

  /** The candidate's chat, by its secret link. */
  async view(token: string): Promise<PublicPreScreen> {
    const row = await this.repository.byTokenHash(hash(token));
    if (!row || row.status === 'cancelled') throw closedLink();
    const { app, job } = await this.context(row);
    const done = answered(row);
    const status = effectiveStatus(row);
    const name =
      (await this.candidates.cards([app.candidateId])).get(app.candidateId)?.fullName ?? null;
    return {
      status,
      candidateFirstName: firstName(name),
      jobTitle: job.title,
      company: job.publicCompany,
      questions: job.questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        type: q.type,
        options: q.options,
        isRequired: q.isRequired,
      })),
      transcript: row.turns.map((t) => ({
        role: t.role as 'bot' | 'candidate',
        text: t.text,
        at: t.createdAt.toISOString(),
      })),
      nextQuestionId: OPEN.includes(status)
        ? (nextQuestion(job.questions, done)?.id ?? null)
        : null,
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  async answer(token: string, input: PreScreenAnswerRequest): Promise<PublicPreScreen> {
    const tokenHash = hash(token);
    const limit = await this.limiter.hit('prescreen', tokenHash, 120, 3_600);
    if (!limit.allowed) {
      throw new AppError(CommonErrorCode.RATE_LIMITED, 'Too many answers. Try again later.', {
        status: HttpStatus.TOO_MANY_REQUESTS,
        details: { retryAfterSeconds: limit.retryAfterSeconds },
      });
    }
    const found = await this.repository.byTokenHash(tokenHash);
    if (!found || found.status === 'cancelled') throw closedLink();
    const { app, job } = await this.context(found);

    await this.repository.transaction(async (tx) => {
      await this.repository.lock(found.id, tx);
      const row = (await this.repository.byTokenHash(tokenHash, tx)) as PreScreenRow;
      if (!OPEN.includes(effectiveStatus(row))) {
        throw conflict('PRESCREEN_CLOSED', 'This chat is already finished or has expired');
      }
      const done = answered(row);
      const q = nextQuestion(job.questions, done);
      if (!q || q.id !== input.questionId) {
        throw conflict(
          'PRESCREEN_OUT_OF_ORDER',
          'That question was already answered. Reload the page.',
        );
      }
      const check = checkOne(q, input.answer);
      if (check.problem) {
        throw new AppError(CommonErrorCode.VALIDATION_FAILED, check.problem, {
          status: HttpStatus.BAD_REQUEST,
          details: { issues: [{ path: 'answer', message: check.problem }] },
        });
      }
      done.set(q.id, check.answer);
      const after = nextQuestion(job.questions, done);
      const turns: Prisma.PreScreenTurnCreateManyInput[] = [
        {
          preScreenId: row.id,
          role: 'candidate',
          questionId: BigInt(q.id),
          text: check.answer || preScreenCopy.skipped,
        },
        after
          ? {
              preScreenId: row.id,
              role: 'bot',
              questionId: BigInt(after.id),
              text: preScreenCopy.question(after),
            }
          : { preScreenId: row.id, role: 'bot', text: preScreenCopy.closing },
      ];
      await tx.preScreenTurn.createMany({ data: turns });
      await tx.preScreen.update({
        where: { id: row.id },
        data: after
          ? { status: 'in_progress', startedAt: row.startedAt ?? new Date() }
          : {
              status: 'completed',
              startedAt: row.startedAt ?? new Date(),
              completedAt: new Date(),
            },
      });
      if (!after) await this.complete(row.id, app, job, done, tx);
    });
    return this.view(token);
  }

  /** Every question answered: the answers become the application's, like an applicant's. */
  private async complete(
    preScreenId: string,
    app: ApplicationRow,
    job: GateJob,
    done: Map<string, string>,
    tx: Prisma.TransactionClient,
  ): Promise<void> {
    const rows = job.questions
      .filter((q) => (done.get(q.id) ?? '') !== '')
      .map((q) => {
        const answer = done.get(q.id) as string;
        return {
          applicationId: app.id,
          questionId: BigInt(q.id),
          prompt: q.prompt,
          answer,
          passed: checkOne(q, answer).passed,
        };
      });
    await this.repository.replaceAnswers(
      app.id,
      rows,
      rows.some((r) => r.passed === false),
      tx,
    );
    await this.audit.record(
      { action: 'applications.prescreen.completed', entityType: 'application', entityId: app.id },
      tx,
    );
    await this.outbox.enqueue(tx, {
      type: 'prescreen.completed',
      aggregateType: 'pre_screen',
      aggregateId: preScreenId,
      payload: { v: 1, preScreenId },
    });
  }

  private async context(row: PreScreenRow): Promise<{ app: ApplicationRow; job: GateJob }> {
    const app = await this.applications.find(row.orgId, row.applicationId);
    const job = app ? (await this.jobs.many([app.jobId])).get(app.jobId) : undefined;
    if (!app || !job) throw closedLink();
    return { app, job };
  }

  private async readable(applicationId: string) {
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
    const rights = await this.access.rights(found.job);
    if (!rights.move)
      throw ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot work on this job');
    return found;
  }
}

function effectiveStatus(row: { status: string; expiresAt: Date }): PreScreenStatus {
  const status = row.status as PreScreenStatus;
  return OPEN.includes(status) && row.expiresAt.getTime() < Date.now() ? 'expired' : status;
}

function firstName(full: string | null): string | null {
  return full?.trim().split(/\s+/)[0] ?? null;
}
