import { Injectable } from '@nestjs/common';
import {
  type ClientJobDetail,
  type CreateClientJobRequest,
  type CreateInternalJobRequest,
  type InternalJobDetail,
  newId,
} from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { OutboxService } from '../../../infra/outbox.service';
import { jobSlug, sanitizeDescription } from '../domain/job-content';
import { JobsRepository } from '../infra/jobs.repository';
import { JobAccess } from './job-access.service';
import { JobInputs } from './job-inputs.service';
import { JobLoader } from './job-loader.service';
import { jobSnapshot } from './job-views.service';

/**
 * FR-CLI-03 (client requisition) and FR-REC-02 (internal job on a client's behalf). Every job
 * starts as a draft; submitting it for approval is a separate step.
 */
@Injectable()
export class CreateJobUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly access: JobAccess,
    private readonly inputs: JobInputs,
    private readonly loader: JobLoader,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  forClient(input: CreateClientJobRequest): Promise<ClientJobDetail> {
    const actor = this.access.actor('client');
    return this.create(
      { ...input, clientOrgId: actor.orgId as string, priority: 'normal', slaHours: null },
      'client',
    ) as Promise<ClientJobDetail>;
  }

  forInternal(input: CreateInternalJobRequest): Promise<InternalJobDetail> {
    this.access.actor('internal');
    return this.create(input, 'internal') as Promise<InternalJobDetail>;
  }

  private async create(
    input: CreateInternalJobRequest,
    audience: 'internal' | 'client',
  ): Promise<InternalJobDetail | ClientJobDetail> {
    const actor = this.access.actor(audience);
    await this.inputs.client(input.clientOrgId);
    const links = await this.inputs.links(input);
    const closesAt = this.inputs.closesAt(input.closesAt);
    const id = newId();
    const orgId = await this.access.tenantId();

    const job = await this.repository.transaction(async (tx) => {
      await this.repository.create(
        {
          id,
          orgId,
          clientOrgId: input.clientOrgId,
          source: audience,
          title: input.title,
          description: sanitizeDescription(input.description),
          minExpMonths: input.minExpMonths,
          maxExpMonths: input.maxExpMonths,
          minCtcPaise: input.minCtcPaise === null ? null : BigInt(input.minCtcPaise),
          maxCtcPaise: input.maxCtcPaise === null ? null : BigInt(input.maxCtcPaise),
          openings: input.openings,
          workMode: input.workMode,
          employmentType: input.employmentType,
          visibility: input.visibility,
          priority: input.priority,
          slaHours: input.slaHours,
          closesAt,
          slug: jobSlug(input.title, id),
          createdBy: actor.userId,
          updatedBy: actor.userId,
        },
        {
          skills: links.skills ?? [],
          locationIds: links.locationIds ?? [],
          questions: links.questions ?? [],
        },
        tx,
      );
      await this.repository.addHistory(
        {
          jobId: id,
          action: 'create',
          fromStatus: null,
          toStatus: 'draft',
          actorId: actor.userId,
          actorType: audience,
        },
        tx,
      );
      const created = await this.loader.reload(id, tx);
      await this.audit.record(
        {
          action: 'jobs.job.created',
          entityType: 'job',
          entityId: id,
          after: jobSnapshot(created),
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'job.updated',
        aggregateType: 'job',
        aggregateId: id,
        payload: { v: 1, jobId: id },
      });
      return created;
    });

    return this.loader.view(job, audience);
  }
}
