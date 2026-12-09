import { Injectable } from '@nestjs/common';
import { type ApplicationDetail, type LogCallRequest, newId } from '@recruit/contracts';
import { AuditService } from '../../activity-audit';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { decide } from '../domain/stage-machine';
import { ApplicationsRepository } from '../infra/applications.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

const LAKH_PAISE = 10_000_000n;
const paise = (lakhs: number | null) =>
  lakhs === null ? null : (BigInt(Math.round(lakhs * 100)) * LAKH_PAISE) / 100n;

/**
 * FR-REC-11: the recruiter logs a call. An interested candidate with CTC, notice and a
 * communication rating confirmed can complete L1, which moves the card to "L1 call done".
 */
@Injectable()
export class ScreeningCallsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly mover: ApplicationMover,
    private readonly read: ReadPipelineUseCase,
    private readonly audit: AuditService,
  ) {}

  async log(applicationId: string, input: LogCallRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const orgId = await this.access.tenantId();
    const app = await this.repository.find(orgId, applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.jobs
      .forInternal(app.jobId, 'applications.application.read')
      .catch(() => {
        throw ApplicationErrors.notFound();
      });
    const rights = await this.access.rights(job);
    if (!rights.move) {
      throw ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot work on this job');
    }
    const state = { stage: app.stage as never, status: app.status as never };
    // Check the move first, so a call is not saved when the L1 step would be refused.
    const completing = input.completeL1 && app.stage !== 'l1_done';
    if (completing) {
      const decision = decide(state, 'move', { rights, jobOpen: job.open }, 'l1_done');
      if (!decision.ok) throw ApplicationErrors.machine(decision.code, decision.message);
    }

    await this.repository.transaction(async (tx) => {
      const id = newId();
      await this.repository.addCall(
        {
          id,
          orgId,
          applicationId: app.id,
          recruiterId: actor.userId,
          outcome: input.outcome,
          currentCtcPaise: paise(input.currentCtcLakhs),
          expectedCtcPaise: paise(input.expectedCtcLakhs),
          noticeDays: input.noticeDays,
          reasonForChange: input.reasonForChange,
          communicationRating: input.communicationRating,
          notes: input.notes,
        },
        tx,
      );
      await this.audit.record(
        {
          action: 'applications.call.logged',
          entityType: 'application',
          entityId: app.id,
          orgId,
          after: { callId: id, outcome: input.outcome },
        },
        tx,
      );
    });
    if (completing) {
      await this.mover.move(
        app,
        job,
        { action: 'move', stage: 'l1_done', note: 'L1 call completed', version: app.version },
        { userId: actor.userId, type: 'internal', rights },
      );
    }
    return this.read.detail(app.id);
  }
}
