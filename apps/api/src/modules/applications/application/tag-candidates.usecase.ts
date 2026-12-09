import { Injectable } from '@nestjs/common';
import { newId, type TagCandidatesRequest, type TagCandidatesResult } from '@recruit/contracts';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';

/**
 * FR-REC-08: a recruiter adds candidates to a job (source "sourced"). Candidates already on the
 * job or no longer in the database are reported, not errors, so a batch from search just works.
 */
@Injectable()
export class TagCandidatesUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(jobId: string, input: TagCandidatesRequest): Promise<TagCandidatesResult> {
    const actor = this.access.actor('internal');
    const job = await this.jobs.forInternal(jobId, 'applications.application.create');
    if (!job.open) {
      throw ApplicationErrors.machine('APPLICATION_JOB_CLOSED', 'This job is closed');
    }
    const orgId = await this.access.tenantId();
    const [existing, tagged] = await Promise.all([
      this.candidates.existing(input.candidateIds),
      this.repository.taggedCandidateIds(job.id, input.candidateIds),
    ]);
    const result: TagCandidatesResult = { created: [], skipped: [] };
    for (const candidateId of input.candidateIds) {
      if (!existing.has(candidateId)) {
        result.skipped.push({ candidateId, reason: 'not_found' });
        continue;
      }
      if (tagged.has(candidateId)) {
        result.skipped.push({ candidateId, reason: 'already_tagged' });
        continue;
      }
      const id = newId();
      const created = await this.repository
        .transaction(async (tx) => {
          await this.repository.create(
            {
              id,
              orgId,
              jobId: job.id,
              candidateId,
              clientOrgId: job.clientOrgId,
              source: 'sourced',
              stage: 'new',
              status: 'active',
              ownerRecruiterId: actor.userId,
              createdBy: actor.userId,
              updatedBy: actor.userId,
            },
            tx,
          );
          await this.repository.addHistory(
            {
              applicationId: id,
              fromStage: null,
              toStage: 'new',
              fromStatus: null,
              toStatus: 'active',
              actorId: actor.userId,
              actorType: 'internal',
            },
            tx,
          );
          await this.audit.record(
            {
              action: 'applications.application.tagged',
              entityType: 'application',
              entityId: id,
              orgId,
              after: { jobId: job.id, candidateId },
            },
            tx,
          );
          await this.outbox.enqueue(tx, {
            type: 'application.created',
            aggregateType: 'application',
            aggregateId: id,
            payload: { v: 1, applicationId: id, jobId: job.id, candidateId },
          });
          return true;
        })
        // Someone tagged or the candidate applied at the same moment.
        .catch((error: unknown) => {
          if ((error as { code?: string }).code === 'P2002') return false;
          throw error;
        });
      if (created) result.created.push({ candidateId, applicationId: id });
      else result.skipped.push({ candidateId, reason: 'already_tagged' });
    }
    return result;
  }
}
