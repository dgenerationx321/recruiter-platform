import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApplicationDetail,
  CONSENT_NOTICE_VERSION,
  type ConsentResponse,
  type MyApplication,
  newId,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { MyApplicationsUseCase } from './my-applications.usecase';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

/**
 * FR-CAN-08: the recruiter asks the candidate to approve sharing with the client; the candidate
 * answers in the portal. Asking after L1 moves the card to "Consent pending".
 */
@Injectable()
export class ConsentsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly mover: ApplicationMover,
    private readonly read: ReadPipelineUseCase,
    private readonly mine: MyApplicationsUseCase,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async request(applicationId: string): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    const rights = await this.access.rights(job);
    if (!rights.move)
      throw ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot work on this job');
    if (
      !job.open ||
      app.status !== 'active' ||
      (app.stage !== 'l1_done' && app.stage !== 'qc_passed')
    ) {
      throw ApplicationErrors.machine(
        'APPLICATION_INVALID_MOVE',
        'Ask for consent after the L1 call or once QC has passed',
      );
    }
    await this.repository.transaction(async (tx) => {
      const latest = await this.repository.latestConsent(app.id, tx);
      if (latest && (latest.status === 'pending' || latest.status === 'accepted')) {
        throw new AppError('CONSENT_ALREADY_REQUESTED', 'Consent is already asked for or given', {
          status: HttpStatus.CONFLICT,
        });
      }
      const id = newId();
      await this.repository.addConsent(
        {
          id,
          orgId: app.orgId,
          candidateId: app.candidateId,
          applicationId: app.id,
          clientOrgId: app.clientOrgId,
          jobId: app.jobId,
          noticeVersion: CONSENT_NOTICE_VERSION,
          requestedBy: actor.userId,
        },
        tx,
      );
      if (app.stage === 'l1_done') {
        await this.mover.advance(
          app,
          'consent_pending',
          { userId: actor.userId, type: 'internal' },
          {},
          tx,
        );
      }
      await this.audit.record(
        {
          action: 'applications.consent.requested',
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          after: { consentId: id },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'consent.requested',
        aggregateType: 'consent',
        aggregateId: id,
        payload: { v: 1, consentId: id },
      });
    });
    return this.read.detail(app.id);
  }

  /** The candidate's answer. Only their own, and only once. */
  async respond(consentId: string, input: ConsentResponse): Promise<MyApplication> {
    const actor = this.access.actor('candidate');
    const me = await this.candidates.self();
    const consent = await this.repository.findConsent(await this.access.tenantId(), consentId);
    if (!consent || consent.candidateId !== me.id) throw ApplicationErrors.notFound();
    const status = input.decision === 'accept' ? 'accepted' : 'declined';
    await this.repository.transaction(async (tx) => {
      if (!(await this.repository.answerConsent(consent.id, status, tx))) {
        throw new AppError('CONSENT_ALREADY_ANSWERED', 'You have already answered this request', {
          status: HttpStatus.CONFLICT,
        });
      }
      await this.audit.record(
        {
          action: `applications.consent.${status}`,
          entityType: 'consent',
          entityId: consent.id,
          orgId: consent.orgId,
          actorId: actor.userId,
          after: { noticeVersion: consent.noticeVersion, applicationId: consent.applicationId },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'consent.responded',
        aggregateType: 'consent',
        aggregateId: consent.id,
        payload: { v: 1, consentId: consent.id, status },
      });
    });
    const view = (await this.mine.list()).find((a) => a.id === consent.applicationId);
    if (!view) throw ApplicationErrors.notFound();
    return view;
  }
}
