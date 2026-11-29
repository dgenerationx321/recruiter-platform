import { Injectable } from '@nestjs/common';
import {
  type ClientJobDetail,
  type InternalJobDetail,
  type JobStatus,
  type UpdateClientJobRequest,
  type UpdateInternalJobRequest,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AuditService } from '../../activity-audit';
import { OutboxService } from '../../../infra/outbox.service';
import { jobSlug, sanitizeDescription } from '../domain/job-content';
import { JobErrors } from '../domain/job-errors';
import { canEdit } from '../domain/job-policy';
import { isTerminal } from '../domain/job-state-machine';
import { JobsRepository } from '../infra/jobs.repository';
import type { JobAudience } from './job-access.service';
import { JobInputs } from './job-inputs.service';
import { JobLoader } from './job-loader.service';
import { jobSnapshot } from './job-views.service';

type UpdateInput = UpdateInternalJobRequest | UpdateClientJobRequest;

const optionalBigInt = (value: number | null | undefined) =>
  value === undefined ? undefined : value === null ? null : BigInt(value);

/**
 * Edit a job's content. Clients edit drafts and jobs sent back to them; our team can also enrich
 * a job after it goes live (FR-REC-02). Closed jobs are read-only.
 */
@Injectable()
export class UpdateJobUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly loader: JobLoader,
    private readonly inputs: JobInputs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  execute(
    id: string,
    input: UpdateInternalJobRequest,
    audience: 'internal',
  ): Promise<InternalJobDetail>;
  execute(id: string, input: UpdateClientJobRequest, audience: 'client'): Promise<ClientJobDetail>;
  async execute(
    id: string,
    input: UpdateInput,
    audience: JobAudience,
  ): Promise<InternalJobDetail | ClientJobDetail> {
    const { job: before, rights } = await this.loader.load(id, audience);
    const status = before.status as JobStatus;
    if (!canEdit({ status, createdBy: before.createdBy }, rights)) {
      if (isTerminal(status) || rights.create || rights.update) throw JobErrors.notEditable(status);
      throw JobErrors.forbidden('You cannot edit this job');
    }

    // Ranges are checked against the stored value when only one end is sent.
    const minExp = input.minExpMonths ?? before.minExpMonths;
    const maxExp = input.maxExpMonths ?? before.maxExpMonths;
    if (maxExp < minExp) {
      throw JobErrors.invalidField(
        'maxExpMonths',
        'Maximum experience must be at least the minimum',
      );
    }
    const minCtc = input.minCtcPaise !== undefined ? input.minCtcPaise : before.minCtcPaise;
    const maxCtc = input.maxCtcPaise !== undefined ? input.maxCtcPaise : before.maxCtcPaise;
    if (minCtc != null && maxCtc != null && BigInt(maxCtc) < BigInt(minCtc)) {
      throw JobErrors.invalidField('maxCtcPaise', 'Maximum CTC must be at least the minimum');
    }
    const workMode = input.workMode ?? before.workMode;
    const locationCount = input.locationIds?.length ?? before.locations.length;
    if (workMode !== 'remote' && locationCount === 0) {
      throw JobErrors.invalidField(
        'locationIds',
        'Add at least one location, or set the work mode to Remote',
      );
    }

    const links = await this.inputs.links(input, before);
    // Client requests never carry the internal-only fields (their schema strips them).
    const internal: Partial<UpdateInternalJobRequest> = input;
    const data: Prisma.JobUncheckedUpdateManyInput = {
      ...(input.title !== undefined ? { title: input.title } : {}),
      // The public URL is fixed once a job has been published.
      ...(input.title !== undefined && !before.publishedAt
        ? { slug: jobSlug(input.title, id) }
        : {}),
      ...(input.description !== undefined
        ? { description: sanitizeDescription(input.description) }
        : {}),
      ...(input.minExpMonths !== undefined ? { minExpMonths: input.minExpMonths } : {}),
      ...(input.maxExpMonths !== undefined ? { maxExpMonths: input.maxExpMonths } : {}),
      ...(input.minCtcPaise !== undefined
        ? { minCtcPaise: optionalBigInt(input.minCtcPaise) }
        : {}),
      ...(input.maxCtcPaise !== undefined
        ? { maxCtcPaise: optionalBigInt(input.maxCtcPaise) }
        : {}),
      ...(input.openings !== undefined ? { openings: input.openings } : {}),
      ...(input.workMode !== undefined ? { workMode: input.workMode } : {}),
      ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
      ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
      ...(input.closesAt !== undefined ? { closesAt: this.inputs.closesAt(input.closesAt) } : {}),
      ...(internal.priority !== undefined ? { priority: internal.priority } : {}),
      ...(internal.slaHours !== undefined ? { slaHours: internal.slaHours } : {}),
      updatedBy: rights.userId,
    };

    const after = await this.repository.transaction(async (tx) => {
      if (!(await this.repository.updateIfVersion(id, input.version, data, tx))) {
        throw JobErrors.versionConflict();
      }
      await this.repository.replaceLinks(id, links, tx);
      const updated = await this.loader.reload(id, tx);
      await this.audit.record(
        {
          action: 'jobs.job.updated',
          entityType: 'job',
          entityId: id,
          before: jobSnapshot(before),
          after: jobSnapshot(updated),
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'job.updated',
        aggregateType: 'job',
        aggregateId: id,
        payload: { v: 1, jobId: id },
      });
      return updated;
    });

    return this.loader.view(after, audience);
  }
}
