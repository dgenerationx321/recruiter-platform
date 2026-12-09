import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApplicationDetail,
  newId,
  type QcDecisionRequest,
  type QcQueueItem,
  type RequestQcRequest,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { MasterRefs } from '../../masters';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

const QUEUE_LIMIT = 200;

/**
 * FR-REC-12: the screener's quality gate. The recruiter sends an L1-done application to QC; the
 * screener passes it (stage "QC passed") or sends it back with a reason and a comment.
 */
@Injectable()
export class QcUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly mover: ApplicationMover,
    private readonly read: ReadPipelineUseCase,
    private readonly candidates: CandidateDirectory,
    private readonly people: UserDirectory,
    private readonly masters: MasterRefs,
    private readonly audit: AuditService,
  ) {}

  async request(applicationId: string, input: RequestQcRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const { app, job, rights } = await this.load(applicationId);
    if (!rights.move) {
      throw ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot work on this job');
    }
    if (!job.open || app.status !== 'active') {
      throw ApplicationErrors.machine(
        'APPLICATION_INVALID_MOVE',
        'Only an active application can go to QC',
      );
    }
    if (app.stage !== 'l1_done' && app.stage !== 'consent_pending') {
      throw ApplicationErrors.machine(
        'APPLICATION_INVALID_MOVE',
        'Complete the L1 call before sending to QC',
      );
    }
    await this.repository.transaction(async (tx) => {
      if (await this.repository.pendingQc(app.id, tx)) {
        throw new AppError('QC_ALREADY_PENDING', 'This application is already waiting for QC', {
          status: HttpStatus.CONFLICT,
        });
      }
      const id = newId();
      await this.repository.addQc(
        {
          id,
          orgId: app.orgId,
          applicationId: app.id,
          jobId: app.jobId,
          note: input.note,
          requestedBy: actor.userId,
        },
        tx,
      );
      await this.audit.record(
        {
          action: 'applications.qc.requested',
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          after: { reviewId: id },
        },
        tx,
      );
    });
    return this.read.detail(app.id);
  }

  async decide(applicationId: string, input: QcDecisionRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const { app, rights } = await this.load(applicationId);
    if (!rights.decideQc) {
      throw ApplicationErrors.machine(
        'APPLICATION_FORBIDDEN',
        'You are not a screener on this job',
      );
    }
    const review = await this.repository.pendingQc(app.id);
    if (!review) {
      throw new AppError('QC_NOT_PENDING', 'Nothing is waiting for QC here', {
        status: HttpStatus.CONFLICT,
      });
    }
    let reasonCodeId: bigint | null = null;
    if (input.decision === 'send_back') {
      const ref = input.reasonId
        ? (await this.masters.resolve('reason-codes', [input.reasonId])).get(input.reasonId)
        : undefined;
      if (!ref?.isActive || ref.category !== 'qc_send_back') throw ApplicationErrors.reason();
      reasonCodeId = BigInt(ref.id);
    }

    await this.repository.transaction(async (tx) => {
      const decided = await this.repository.decideQc(
        review.id,
        {
          status: input.decision === 'pass' ? 'passed' : 'sent_back',
          checklist: input.checklist,
          comment: input.comment,
          reasonCodeId,
          screenerId: actor.userId,
          decidedAt: new Date(),
        },
        tx,
      );
      if (!decided) {
        throw new AppError('QC_NOT_PENDING', 'Someone else decided this review first', {
          status: HttpStatus.CONFLICT,
        });
      }
      if (input.decision === 'pass') {
        await this.mover.advance(
          app,
          'qc_passed',
          { userId: actor.userId, type: 'internal' },
          { note: input.comment },
          tx,
        );
      } else {
        // The stage stays; the history shows the send-back and why.
        await this.repository.addHistory(
          {
            applicationId: app.id,
            fromStage: app.stage as never,
            toStage: app.stage as never,
            fromStatus: 'active',
            toStatus: 'active',
            reasonCodeId,
            note: `Sent back by QC: ${input.comment ?? ''}`.trim(),
            actorId: actor.userId,
            actorType: 'internal',
          },
          tx,
        );
      }
      await this.audit.record(
        {
          action: `applications.qc.${input.decision === 'pass' ? 'passed' : 'sent_back'}`,
          entityType: 'application',
          entityId: app.id,
          orgId: app.orgId,
          after: {
            reviewId: review.id,
            ...(reasonCodeId ? { reasonCodeId: reasonCodeId.toString() } : {}),
          },
        },
        tx,
      );
    });
    return this.read.detail(app.id);
  }

  /** The screener's queue: reviews waiting on jobs they screen, oldest first. */
  async queue(): Promise<QcQueueItem[]> {
    this.access.actor('internal');
    const rows = await this.repository.qcQueue(await this.access.tenantId(), QUEUE_LIMIT);
    const jobs = await this.jobs.many(rows.map((r) => r.jobId));
    const allowed = new Set<string>();
    for (const job of jobs.values()) {
      if (await this.jobs.allows(job, 'screening.qc.decide')) allowed.add(job.id);
    }
    const mine = rows.filter((r) => allowed.has(r.jobId));
    const [cards, people] = await Promise.all([
      this.candidates.cards(mine.map((r) => r.application.candidateId)),
      this.people.findMany(mine.map((r) => r.requestedBy)),
    ]);
    return mine.flatMap((r) => {
      const job = jobs.get(r.jobId);
      if (!job) return [];
      const c = cards.get(r.application.candidateId);
      const by = people.get(r.requestedBy);
      return [
        {
          reviewId: r.id,
          applicationId: r.applicationId,
          job: { id: job.id, title: job.title, clientName: job.clientName },
          candidate: {
            id: r.application.candidateId,
            fullName: c?.fullName ?? null,
            currentTitle: c?.currentTitle ?? null,
          },
          score: r.application.aiScore,
          requestedBy: by ? { id: by.id, fullName: by.fullName, email: by.email } : null,
          requestedAt: r.requestedAt.toISOString(),
          note: r.note,
        },
      ];
    });
  }

  private async load(applicationId: string) {
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    return { app, job, rights: await this.access.rights(job) };
  }
}
