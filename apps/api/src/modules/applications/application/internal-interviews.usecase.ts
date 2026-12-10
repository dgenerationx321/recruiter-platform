import { Injectable } from '@nestjs/common';
import type {
  ApplicationDetail,
  CancelInterviewRequest,
  ClientSubmissionStatus,
  InterviewOutcomeRequest,
  PersonRef,
  PickInterviewSlotRequest,
  RescheduleInterviewRequest,
  ScheduleInterviewRequest,
} from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { InterviewErrors } from '../domain/interview-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { type InterviewContextRow, InterviewsRepository } from '../infra/interviews.repository';
import { ApplicationAccess } from './application-access.service';
import { InterviewWorkflow } from './interview-workflow.service';
import { ReadPipelineUseCase } from './read-pipeline.usecase';

/**
 * FR-REC-16: our team coordinates interviews on the client's behalf: sets up rounds, moves
 * them, picks a slot the candidate agreed by phone, and records no-shows.
 */
@Injectable()
export class InternalInterviewsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly interviews: InterviewsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly workflow: InterviewWorkflow,
    private readonly people: UserDirectory,
    private readonly read: ReadPipelineUseCase,
  ) {}

  async schedule(
    applicationId: string,
    input: ScheduleInterviewRequest,
  ): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    await this.allowed(app.jobId, true);
    const clientStatus = (await this.repository.clientStatus(
      app.id,
    )) as ClientSubmissionStatus | null;
    await this.workflow.schedule(app, clientStatus, input, {
      userId: actor.userId,
      type: 'internal',
    });
    return this.read.detail(app.id);
  }

  /** The client's people who can sit on the panel. */
  async interviewers(applicationId: string): Promise<PersonRef[]> {
    this.access.actor('internal');
    const app = await this.repository.find(await this.access.tenantId(), applicationId);
    if (!app) throw ApplicationErrors.notFound();
    await this.allowed(app.jobId, false);
    const members = await this.people.orgMembers(app.clientOrgId);
    return members
      .filter((m) => m.userType === 'client')
      .map((m) => ({ id: m.id, fullName: m.fullName, email: m.email }));
  }

  async reschedule(id: string, input: RescheduleInterviewRequest): Promise<ApplicationDetail> {
    return this.on(id, (iv, actor) => this.workflow.reschedule(iv, input, actor));
  }

  async cancel(id: string, input: CancelInterviewRequest): Promise<ApplicationDetail> {
    return this.on(id, (iv, actor) => this.workflow.cancel(iv, input, actor));
  }

  async outcome(id: string, input: InterviewOutcomeRequest): Promise<ApplicationDetail> {
    return this.on(id, (iv, actor) => this.workflow.outcome(iv, input, actor));
  }

  /** The recruiter fixes the slot the candidate chose on a call. */
  async pickSlot(id: string, input: PickInterviewSlotRequest): Promise<ApplicationDetail> {
    return this.on(id, (iv, actor) => this.workflow.pickSlot(iv, input, actor));
  }

  private async on(
    id: string,
    change: (iv: InterviewContextRow, actor: { userId: string; type: 'internal' }) => Promise<void>,
  ): Promise<ApplicationDetail> {
    const actor = this.access.actor('internal');
    const iv = await this.interviews.find(await this.access.tenantId(), id);
    if (!iv) throw InterviewErrors.notFound();
    await this.allowed(iv.jobId, false);
    await change(iv, { userId: actor.userId, type: 'internal' });
    return this.read.detail(iv.applicationId);
  }

  /** interviews.interview.manage on the job; setting up a new round also needs it open. */
  private async allowed(jobId: string, needOpen: boolean): Promise<void> {
    const job = await this.jobs.forInternal(jobId, 'applications.application.read').catch(() => {
      throw ApplicationErrors.notFound();
    });
    const rights = await this.access.rights(job);
    if (!rights.interview) throw InterviewErrors.forbidden();
    if (needOpen && !job.open) {
      throw InterviewErrors.notNow('This job is closed; new rounds cannot be set up');
    }
  }
}
