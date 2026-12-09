import { Injectable } from '@nestjs/common';
import {
  cleanRubric,
  type JobRubric,
  type JobRubricState,
  type RubricCriterion,
  type RubricSource,
  type RubricStatus,
  type UpdateRubricRequest,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { type GateJob, JobGate } from '../../jobs';
import { RubricErrors } from '../domain/rubric-errors';
import { type RubricRow, RubricsRepository } from '../infra/rubrics.repository';
import { ScreeningUseCase } from './screening.usecase';

/**
 * The job's scoring rubric (docs/prd.md §6.2 step 1): read it, edit it, lock it for scoring,
 * unlock it, or ask AI for a fresh draft. Editing makes it ours: AI never overwrites it again
 * unless someone asks for a new draft.
 */
@Injectable()
export class RubricUseCase {
  constructor(
    private readonly repository: RubricsRepository,
    private readonly jobs: JobGate,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly screening: ScreeningUseCase,
  ) {}

  async get(jobId: string): Promise<JobRubricState> {
    const job = await this.jobs.forInternal(jobId, 'screening.ai.read');
    const edit = await this.jobs.allows(job, 'screening.rubric.manage');
    const row = await this.repository.find(job.orgId, job.id);
    return {
      rubric: row ? await this.view(row, edit) : null,
      // Drafted when the job goes live; until it lands, say it is on its way.
      generating: !row && job.open,
      can: { edit },
    };
  }

  async update(jobId: string, input: UpdateRubricRequest): Promise<JobRubric> {
    return this.change(jobId, input.version, 'screening.rubric.updated', (row) => {
      if (row.status === 'locked') throw RubricErrors.locked();
      return {
        criteria: cleanRubric(input.criteria),
        source: 'manual',
      };
    });
  }

  /** Locking puts the rubric to work: applications not yet ranked are scored against it. */
  async lock(jobId: string, version: number, actorId: string): Promise<JobRubric> {
    const locked = await this.change(jobId, version, 'screening.rubric.locked', (row) => {
      if (row.status === 'locked') throw RubricErrors.locked();
      return { status: 'locked', lockedAt: new Date(), lockedBy: actorId };
    });
    await this.screening.screenUnscored(
      await this.jobs.forInternal(jobId, 'screening.rubric.manage'),
    );
    return locked;
  }

  unlock(jobId: string, version: number): Promise<JobRubric> {
    return this.change(jobId, version, 'screening.rubric.unlocked', (row) => {
      if (row.status !== 'locked') throw RubricErrors.notLocked();
      return { status: 'draft', lockedAt: null, lockedBy: null };
    });
  }

  /** Hands the rubric back to AI and queues a fresh draft from the current JD. */
  regenerate(jobId: string, version: number): Promise<JobRubric> {
    return this.change(
      jobId,
      version,
      'screening.rubric.regenerate_requested',
      (row) => {
        if (row.status === 'locked') throw RubricErrors.locked();
        return { source: 'ai' };
      },
      true,
    );
  }

  private async change(
    jobId: string,
    version: number,
    action: string,
    patch: (row: RubricRow) => Prisma.JobRubricUncheckedUpdateManyInput,
    requestDraft = false,
  ): Promise<JobRubric> {
    const job: GateJob = await this.jobs.forInternal(jobId, 'screening.rubric.manage');
    const row = await this.repository.find(job.orgId, job.id);
    if (!row) throw RubricErrors.notFound();
    const data = patch(row);
    await this.repository.transaction(async (tx) => {
      const ok = await this.repository.updateIfVersion(job.id, version, data, tx);
      if (!ok) throw RubricErrors.versionConflict();
      await this.audit.record(
        {
          action,
          entityType: 'job',
          entityId: job.id,
          orgId: row.orgId,
          before: { status: row.status, source: row.source, version: row.version },
          after: {
            ...('status' in data ? { status: data.status as string } : {}),
            version: version + 1,
          },
        },
        tx,
      );
      if (requestDraft) {
        await this.outbox.enqueue(tx, {
          type: 'rubric.requested',
          aggregateType: 'job',
          aggregateId: job.id,
          payload: { v: 1, jobId: job.id },
        });
      }
    });
    const saved = await this.repository.find(job.orgId, job.id);
    if (!saved) throw RubricErrors.notFound();
    return this.view(saved, true);
  }

  private async view(row: RubricRow, edit: boolean): Promise<JobRubric> {
    const lockedBy = row.lockedBy
      ? (await this.people.findMany([row.lockedBy])).get(row.lockedBy)
      : undefined;
    return {
      jobId: row.jobId,
      status: row.status as RubricStatus,
      source: row.source as RubricSource,
      criteria: row.criteria as unknown as RubricCriterion[],
      version: row.version,
      generatedAt: row.generatedAt?.toISOString() ?? null,
      lockedAt: row.lockedAt?.toISOString() ?? null,
      lockedBy: lockedBy
        ? { id: lockedBy.id, fullName: lockedBy.fullName, email: lockedBy.email }
        : null,
      updatedAt: row.updatedAt.toISOString(),
      can: { edit: edit && row.status !== 'locked', manage: edit },
    };
  }
}
