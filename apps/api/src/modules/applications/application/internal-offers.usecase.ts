import { Injectable } from '@nestjs/common';
import {
  addDays,
  type ApplicationDetail,
  type ClientSubmissionStatus,
  type FollowUpQuery,
  type FollowUpQueueItem,
  istToday,
  type MakeOfferRequest,
  type RecordExitRequest,
  type RecordFollowUpRequest,
  type RecordJoiningRequest,
  type UpdateOfferRequest,
} from '@recruit/contracts';
import { CandidateDirectory } from '../../candidates';
import { type GateJob, JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { dbDate, isoDay } from '../domain/offer-rules';
import { ApplicationsRepository } from '../infra/applications.repository';
import { OffersRepository } from '../infra/offers.repository';
import { ApplicationAccess } from './application-access.service';
import { OfferWorkflow } from './offer-workflow.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

const forbidden = () =>
  ApplicationErrors.machine('APPLICATION_FORBIDDEN', 'You cannot record offers on this job');

/** FR-REC-17: our team records offers and joining for the client, and the check-ins after. */
@Injectable()
export class InternalOffersUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly offers: OffersRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly workflow: OfferWorkflow,
    private readonly read: ReadPipelineUseCase,
  ) {}

  async make(applicationId: string, input: MakeOfferRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    const job = await this.allowed(app.jobId);
    if (!job.open) {
      throw ApplicationErrors.machine('APPLICATION_JOB_CLOSED', 'This job is closed');
    }
    const clientStatus = (await this.repository.clientStatus(
      app.id,
    )) as ClientSubmissionStatus | null;
    await this.workflow.make(app, clientStatus, input, { userId: actor.userId, type: 'internal' });
    return this.read.detail(app.id);
  }

  async update(offerId: string, input: UpdateOfferRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const offer = await this.offers.findOffer(await this.access.tenantId(), offerId);
    if (!offer) throw ApplicationErrors.notFound();
    await this.allowed(offer.jobId);
    await this.workflow.update(offer, input, { userId: actor.userId, type: 'internal' });
    return this.read.detail(offer.applicationId);
  }

  async recordJoining(
    applicationId: string,
    input: RecordJoiningRequest,
  ): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    await this.allowed(app.jobId);
    await this.workflow.recordJoining(app, input, { userId: actor.userId, type: 'internal' });
    return this.read.detail(app.id);
  }

  async exit(joiningId: string, input: RecordExitRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const joining = await this.offers.findJoining(await this.access.tenantId(), joiningId);
    if (!joining) throw ApplicationErrors.notFound();
    await this.allowed(joining.jobId);
    await this.workflow.exit(joining, input, { userId: actor.userId, type: 'internal' });
    return this.read.detail(joining.applicationId);
  }

  async followUp(followUpId: string, input: RecordFollowUpRequest): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const row = await this.offers.findFollowUp(await this.access.tenantId(), followUpId);
    if (!row) throw ApplicationErrors.notFound();
    await this.allowed(row.joining.jobId);
    const today = istToday();
    if (addDays(today, 7) < isoDay(row.dueOn)) {
      throw ApplicationErrors.machine('APPLICATION_INVALID_MOVE', 'This check-in is not due yet');
    }
    await this.workflow.followUp(row, input, { userId: actor.userId, type: 'internal' });
    return this.read.detail(row.joining.applicationId);
  }

  /** FR-REC-17: check-ins due for hires on jobs the person can see. */
  async due(query: FollowUpQuery): Promise<FollowUpQueueItem[]> {
    this.access.actor('internal');
    const today = istToday();
    const until =
      query.due === 'overdue'
        ? dbDate(addDays(today, -1))
        : query.due === 'week'
          ? dbDate(addDays(today, 7))
          : null;
    const rows = await this.offers.dueFollowUps(await this.access.tenantId(), until, 300);
    const jobs = await this.jobs.many(rows.map((r) => r.joining.jobId));
    const visible = new Map<string, boolean>();
    for (const job of jobs.values()) {
      visible.set(job.id, await this.jobs.allows(job, 'offers.offer.read'));
    }
    const shown = rows.filter((r) => visible.get(r.joining.jobId));
    const cards = await this.candidates.cards(shown.map((r) => r.joining.candidateId));
    return shown.map((r) => {
      const job = jobs.get(r.joining.jobId) as GateJob;
      const dueOn = isoDay(r.dueOn);
      return {
        id: r.id,
        day: r.day,
        dueOn,
        overdue: dueOn < today,
        applicationId: r.joining.applicationId,
        job: { id: job.id, title: job.title, clientName: job.clientName },
        candidate: {
          id: r.joining.candidateId,
          fullName: cards.get(r.joining.candidateId)?.fullName ?? null,
        },
        joinedOn: r.joining.joinedOn ? isoDay(r.joining.joinedOn) : '',
        guaranteeEndsOn: r.joining.replacementDueBy ? isoDay(r.joining.replacementDueBy) : '',
      };
    });
  }

  private async allowed(jobId: string): Promise<GateJob> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read').catch(() => {
      throw ApplicationErrors.notFound();
    });
    if (!(await this.access.rights(job)).offer) throw forbidden();
    return job;
  }
}
