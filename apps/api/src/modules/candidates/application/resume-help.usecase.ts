import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  newId,
  RESUME_HELP_LIMITS,
  type ResumeHelpItem,
  type ResumeHelpRequest,
  type ResumeHelpResult,
  type ResumeHelpStatus,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { JobBoard } from '../../jobs';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateAccess } from './candidate-access.service';
import { MyCandidate } from './my-candidate.service';

const RECENT = 5;

/**
 * FR-CAN-12: a candidate asks for help with their resume, optionally against a job on the
 * board. The request is queued and the worker writes it (no AI in a request handler); the
 * portal polls. Limited per day, since each request is a model call.
 */
@Injectable()
export class ResumeHelpUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly access: CandidateAccess,
    private readonly mine: MyCandidate,
    private readonly board: JobBoard,
    private readonly limiter: RateLimiter,
    private readonly outbox: OutboxService,
  ) {}

  async request(input: ResumeHelpRequest): Promise<ResumeHelpItem> {
    this.access.actor('candidate');
    const me = await this.mine.load();
    let jobTitle: string | null = null;
    if (input.jobId) {
      const [job] = await this.board.byIds([input.jobId]);
      jobTitle = job?.title ?? null;
      if (!job) {
        throw new AppError(CommonErrorCode.NOT_FOUND, 'This job is no longer open', {
          status: HttpStatus.NOT_FOUND,
        });
      }
    }
    const limit = await this.limiter.hit('resume_help', me.id, RESUME_HELP_LIMITS.perDay, 86_400);
    if (!limit.allowed) {
      throw new AppError(
        CommonErrorCode.RATE_LIMITED,
        `You can ask for help ${RESUME_HELP_LIMITS.perDay} times a day. Try again tomorrow.`,
        {
          status: HttpStatus.TOO_MANY_REQUESTS,
          details: { retryAfterSeconds: limit.retryAfterSeconds },
        },
      );
    }
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await tx.resumeHelp.create({
        data: { id, orgId: me.orgId, candidateId: me.id, jobId: input.jobId, jobTitle },
      });
      await this.outbox.enqueue(tx, {
        type: 'resume_help.requested',
        aggregateType: 'resume_help',
        aggregateId: id,
        payload: { v: 1, helpId: id },
      });
    });
    return this.get(id);
  }

  async get(id: string): Promise<ResumeHelpItem> {
    this.access.actor('candidate');
    const me = await this.mine.load();
    const row = await this.repository.db.resumeHelp.findFirst({
      where: { id, candidateId: me.id },
    });
    if (!row) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'Not found', { status: HttpStatus.NOT_FOUND });
    }
    return this.items([row])[0]!;
  }

  async recent(): Promise<ResumeHelpItem[]> {
    this.access.actor('candidate');
    const me = await this.mine.load();
    const rows = await this.repository.db.resumeHelp.findMany({
      where: { candidateId: me.id },
      orderBy: { createdAt: 'desc' },
      take: RECENT,
    });
    return this.items(rows);
  }

  private items(
    rows: {
      id: string;
      status: string;
      mode: string | null;
      jobId: string | null;
      jobTitle: string | null;
      result: unknown;
      createdAt: Date;
    }[],
  ): ResumeHelpItem[] {
    return rows.map((r) => ({
      id: r.id,
      status: r.status as ResumeHelpStatus,
      mode: r.mode as ResumeHelpItem['mode'],
      job: r.jobId ? { id: r.jobId, title: r.jobTitle ?? 'A job' } : null,
      result: (r.result as ResumeHelpResult | null) ?? null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
