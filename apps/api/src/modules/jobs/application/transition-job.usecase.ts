import { Injectable } from '@nestjs/common';
import type {
  ClientJobDetail,
  InternalJobDetail,
  JobAction,
  JobCloseOutcome,
  JobStatus,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { OutboxService } from '../../../infra/outbox.service';
import { JobErrors } from '../domain/job-errors';
import { type JobRights, mayTake } from '../domain/job-policy';
import { canTransition, nextStatus } from '../domain/job-state-machine';
import { type JobRecord, JobsRepository } from '../infra/jobs.repository';
import type { JobAudience } from './job-access.service';
import { JobInputs } from './job-inputs.service';
import { JobLoader } from './job-loader.service';

export interface TransitionInput {
  version: number;
  note?: string | undefined;
  outcome?: JobCloseOutcome;
  reasonCodeId?: string;
}

const AUDIT_ACTION: Record<JobAction, string> = {
  submit: 'jobs.job.submitted',
  approve: 'jobs.job.approved',
  request_changes: 'jobs.job.changes_requested',
  pause: 'jobs.job.paused',
  resume: 'jobs.job.resumed',
  close: 'jobs.job.closed',
};

/**
 * Every job status change (docs/lld-api.md §11.1): checks the state machine and the caller's
 * rights, then writes the status, a history row, an audit entry and the domain events in one
 * transaction (FR-CLI-05, FR-REC-03).
 */
@Injectable()
export class TransitionJobUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly loader: JobLoader,
    private readonly inputs: JobInputs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  execute(
    id: string,
    action: JobAction,
    input: TransitionInput,
    audience: 'internal',
  ): Promise<InternalJobDetail>;
  execute(
    id: string,
    action: JobAction,
    input: TransitionInput,
    audience: 'client',
  ): Promise<ClientJobDetail>;
  async execute(
    id: string,
    action: JobAction,
    input: TransitionInput,
    audience: JobAudience,
  ): Promise<InternalJobDetail | ClientJobDetail> {
    const { job, rights } = await this.loader.load(id, audience);
    this.authorize(job, rights, action);
    const reasonCodeId = input.reasonCodeId
      ? await this.inputs.closeReason(input.reasonCodeId)
      : null;

    const after = await this.repository.transaction(async (tx) => {
      await this.apply(tx, job, input.version, action, rights, audience, {
        note: input.note ?? null,
        outcome: input.outcome,
        reasonCodeId,
      });
      return this.loader.reload(id, tx);
    });
    return this.loader.view(after, audience);
  }

  /**
   * An approver's own job goes live in one step (FR-REC-03). History still shows the submit and
   * the approval, so the audit trail reads the same as for a client job.
   */
  async publish(id: string, input: TransitionInput): Promise<InternalJobDetail> {
    const { job, rights } = await this.loader.load(id, 'internal');
    if (job.status === 'pending_approval') return this.execute(id, 'approve', input, 'internal');
    this.authorize(job, rights, 'submit');
    if (!rights.approve) throw JobErrors.forbidden('You cannot approve this job');

    const after = await this.repository.transaction(async (tx) => {
      await this.apply(tx, job, input.version, 'submit', rights, 'internal', { note: null });
      const submitted = await this.loader.reload(id, tx);
      await this.apply(tx, submitted, submitted.version, 'approve', rights, 'internal', {
        note: input.note ?? null,
      });
      return this.loader.reload(id, tx);
    });
    return this.loader.view(after, 'internal');
  }

  private authorize(job: JobRecord, rights: JobRights, action: JobAction): void {
    const status = job.status as JobStatus;
    if (!canTransition(status, action)) throw JobErrors.invalidTransition(status, action);
    if (!mayTake({ status, createdBy: job.createdBy }, rights, action)) {
      throw JobErrors.forbidden();
    }
  }

  private async apply(
    tx: Prisma.TransactionClient,
    job: JobRecord,
    version: number,
    action: JobAction,
    rights: JobRights,
    audience: JobAudience,
    extra: {
      note: string | null;
      outcome?: JobCloseOutcome | undefined;
      reasonCodeId?: bigint | null;
    },
  ): Promise<void> {
    const from = job.status as JobStatus;
    const to = nextStatus(from, action, extra.outcome);
    const now = new Date();
    const data: Prisma.JobUncheckedUpdateManyInput = {
      status: to,
      updatedBy: rights.userId,
      ...(action === 'submit' ? { submittedAt: now } : {}),
      ...(action === 'approve'
        ? { approvedBy: rights.userId, approvedAt: now, publishedAt: job.publishedAt ?? now }
        : {}),
      ...(action === 'close' ? { closedAt: now, closeReasonId: extra.reasonCodeId ?? null } : {}),
    };
    if (!(await this.repository.updateIfVersion(job.id, version, data, tx))) {
      throw JobErrors.versionConflict();
    }
    await this.repository.addHistory(
      {
        jobId: job.id,
        action,
        fromStatus: from,
        toStatus: to,
        reasonCodeId: extra.reasonCodeId ?? null,
        note: extra.note,
        actorId: rights.userId,
        actorType: audience,
      },
      tx,
    );
    await this.audit.record(
      {
        action: AUDIT_ACTION[action],
        entityType: 'job',
        entityId: job.id,
        before: { status: from },
        after: {
          status: to,
          ...(extra.note ? { note: extra.note } : {}),
          ...(extra.reasonCodeId ? { reasonCodeId: extra.reasonCodeId.toString() } : {}),
        },
      },
      tx,
    );

    const event = { aggregateType: 'job', aggregateId: job.id } as const;
    await this.outbox.enqueue(tx, {
      ...event,
      type: 'job.status_changed',
      payload: { v: 1, jobId: job.id, from, to },
    });
    if (action === 'submit') {
      await this.outbox.enqueue(tx, {
        ...event,
        type: 'job.submitted_for_approval',
        payload: { v: 1, jobId: job.id },
      });
    }
    if (action === 'approve') {
      await this.outbox.enqueue(tx, {
        ...event,
        type: 'job.published',
        payload: { v: 1, jobId: job.id },
      });
    }
  }
}
