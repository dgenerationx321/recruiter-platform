import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApplicationDetail,
  newId,
  OWNERSHIP_DAYS,
  type SubmitApplicationRequest,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

/**
 * FR-REC-13: sends a QC-passed, consented application to the client with a submission card,
 * after the ownership check. The submitting side becomes the candidate's owner for the client
 * for OWNERSHIP_DAYS.
 */
@Injectable()
export class SubmitApplicationUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly mover: ApplicationMover,
    private readonly read: ReadPipelineUseCase,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(
    applicationId: string,
    input: SubmitApplicationRequest,
  ): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    if (!(await this.access.rights(job)).submit) {
      throw ApplicationErrors.machine(
        'APPLICATION_FORBIDDEN',
        'You cannot submit candidates on this job',
      );
    }
    const readiness = await this.read.readiness(app, job, actor.userId);
    if (!readiness.ready) {
      throw new AppError('SUBMISSION_NOT_READY', readiness.blockers.join('; '), {
        status: HttpStatus.CONFLICT,
        details: { blockers: readiness.blockers },
      });
    }
    const consent = await this.repository.latestConsent(app.id);
    if (consent?.status !== 'accepted') throw ApplicationErrors.notFound();

    const id = newId();
    const now = new Date();
    await this.repository.transaction(async (tx) => {
      await this.repository.addSubmission(
        {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          clientOrgId: app.clientOrgId,
          jobId: app.jobId,
          candidateId: app.candidateId,
          submittedBy: actor.userId,
          consentId: consent.id,
          summary: input.summary,
          keyPoints: input.keyPoints,
        },
        tx,
      );
      const owner = await this.repository.activeOwnership(
        app.candidateId,
        app.clientOrgId,
        now,
        tx,
      );
      if (!owner) {
        await this.repository.addOwnership(
          {
            id: newId(),
            orgId: app.orgId,
            candidateId: app.candidateId,
            clientOrgId: app.clientOrgId,
            recruiterId: app.ownerRecruiterId ?? actor.userId,
            startsAt: now,
            expiresAt: new Date(now.getTime() + OWNERSHIP_DAYS * 86_400_000),
          },
          tx,
        );
      }
      await this.mover.advance(
        app,
        'submitted',
        { userId: actor.userId, type: 'internal' },
        {},
        tx,
      );
      await this.audit.record(
        {
          action: 'submissions.submission.created',
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          after: { submissionId: id },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'submission.created',
        aggregateType: 'submission',
        aggregateId: id,
        payload: { v: 1, submissionId: id },
      });
    });
    return this.read.detail(app.id);
  }
}
