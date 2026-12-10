import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CancelInterviewRequest,
  type ClientInterviewDetail,
  type ClientInterviewListItem,
  type ClientInterviewsQuery,
  type ClientSubmissionDetail,
  type ClientSubmissionStatus,
  CommonErrorCode,
  type InterviewFeedbackRequest,
  type InterviewMode,
  type InterviewOutcomeRequest,
  type InterviewStatus,
  type PersonRef,
  type PickInterviewSlotRequest,
  type RescheduleInterviewRequest,
  type ScheduleInterviewRequest,
} from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { InterviewErrors } from '../domain/interview-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { type InterviewContextRow, InterviewsRepository } from '../infra/interviews.repository';
import { ApplicationAccess } from './application-access.service';
import { ClientSubmissionsUseCase } from './client-submissions.usecase';
import { clientViewer, type InterviewViewer, InterviewViews } from './interview-views.service';
import { InterviewWorkflow } from './interview-workflow.service';

type ClientActor = RequestActor & { orgId: string };

/**
 * FR-CLI-09: the client sets up rounds for shortlisted profiles, picks the panel, and each
 * interviewer records a scorecard. Interviewers see only the rounds on their panel.
 */
@Injectable()
export class ClientInterviewsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly interviews: InterviewsRepository,
    private readonly access: ApplicationAccess,
    private readonly jobs: JobGate,
    private readonly candidates: CandidateDirectory,
    private readonly people: UserDirectory,
    private readonly workflow: InterviewWorkflow,
    private readonly views: InterviewViews,
    private readonly submissions: ClientSubmissionsUseCase,
  ) {}

  async schedule(
    submissionId: string,
    input: ScheduleInterviewRequest,
  ): Promise<ClientSubmissionDetail> {
    const actor = this.client();
    const [row] = await this.repository.clientSubmissions(
      await this.access.tenantId(),
      actor.orgId,
      { id: submissionId },
    );
    if (!row) throw notFound('Submission not found');
    const app = await this.repository.find(row.orgId, row.applicationId);
    if (!app) throw notFound('Submission not found');
    await this.workflow.schedule(app, row.clientStatus as ClientSubmissionStatus, input, {
      userId: actor.userId,
      type: 'client',
    });
    return this.submissions.detail(submissionId);
  }

  /** The client's own people, for the panel picker. */
  async interviewers(): Promise<PersonRef[]> {
    const actor = this.client();
    const members = await this.people.orgMembers(actor.orgId);
    return members.map((m) => ({ id: m.id, fullName: m.fullName, email: m.email }));
  }

  reschedule(id: string, input: RescheduleInterviewRequest): Promise<ClientSubmissionDetail> {
    return this.manage(id, (iv, actor) => this.workflow.reschedule(iv, input, actor));
  }

  cancel(id: string, input: CancelInterviewRequest): Promise<ClientSubmissionDetail> {
    return this.manage(id, (iv, actor) => this.workflow.cancel(iv, input, actor));
  }

  outcome(id: string, input: InterviewOutcomeRequest): Promise<ClientSubmissionDetail> {
    return this.manage(id, (iv, actor) => this.workflow.outcome(iv, input, actor));
  }

  pickSlot(id: string, input: PickInterviewSlotRequest): Promise<ClientSubmissionDetail> {
    return this.manage(id, (iv, actor) => this.workflow.pickSlot(iv, input, actor));
  }

  /** Upcoming or past rounds; an interviewer sees only their own panels. */
  async list(query: ClientInterviewsQuery): Promise<ClientInterviewListItem[]> {
    const actor = this.client();
    const viewer = clientViewer(actor.userId);
    const rows = await this.interviews.clientList(await this.access.tenantId(), actor.orgId, {
      when: query.when,
      now: new Date(),
      participantId: viewer.feedback === 'own' ? actor.userId : undefined,
    });
    const [cards, jobs] = await Promise.all([
      this.candidates.cards(rows.map((r) => r.candidateId)),
      this.jobs.many(rows.map((r) => r.jobId)),
    ]);
    return rows.flatMap((r) => {
      const submissionId = r.application.submission?.id;
      if (!submissionId) return [];
      const card = cards.get(r.candidateId);
      return [
        {
          id: r.id,
          submissionId,
          job: { id: r.jobId, title: jobs.get(r.jobId)?.title ?? 'Job' },
          candidate: {
            fullName: card?.fullName ?? null,
            currentTitle: card?.currentTitle ?? null,
          },
          roundNo: r.roundNo,
          title: r.title,
          mode: r.mode as InterviewMode,
          status: r.status as InterviewStatus,
          start: r.scheduledStart?.toISOString() ?? null,
          end: r.scheduledEnd?.toISOString() ?? null,
          mine: r.participants.some((p) => p.userId === actor.userId),
          feedbackGiven: r.feedback.some((f) => f.userId === actor.userId),
        },
      ];
    });
  }

  async detail(id: string): Promise<ClientInterviewDetail> {
    const actor = this.client();
    const viewer = clientViewer(actor.userId);
    const iv = await this.visible(id, actor, viewer);
    const submissionId = iv.application.submission?.id;
    if (!submissionId) throw InterviewErrors.notFound();
    const [[item], cards, jobs] = await Promise.all([
      this.views.items([iv], viewer),
      this.candidates.cards([iv.candidateId]),
      this.jobs.many([iv.jobId]),
    ]);
    if (!item) throw InterviewErrors.notFound();
    const card = cards.get(iv.candidateId);
    const mine = iv.feedback.find((f) => f.userId === actor.userId);
    return {
      interview: item,
      submissionId,
      job: { id: iv.jobId, title: jobs.get(iv.jobId)?.title ?? 'Job' },
      candidate: {
        fullName: card?.fullName ?? null,
        headline: card?.headline ?? null,
        currentTitle: card?.currentTitle ?? null,
        currentCompany: card?.currentCompany ?? null,
        totalExpMonths: card?.totalExpMonths ?? null,
        skills: card?.skills ?? [],
      },
      myFeedback: mine ? (item.feedback.find((f) => f.id === mine.id) ?? null) : null,
    };
  }

  /** FR-CLI-09: the signed-in interviewer's scorecard. */
  async feedback(id: string, input: InterviewFeedbackRequest): Promise<ClientInterviewDetail> {
    const actor = this.client();
    const viewer = clientViewer(actor.userId);
    const iv = await this.visible(id, actor, viewer);
    const onPanel = iv.participants.some((p) => p.userId === actor.userId);
    if (viewer.feedback === null || (viewer.feedback === 'own' && !onPanel)) {
      throw InterviewErrors.forbidden('Only the panel can give feedback on this round');
    }
    await this.workflow.feedback(iv, input, { userId: actor.userId, type: 'client' });
    return this.detail(id);
  }

  private async manage(
    id: string,
    change: (iv: InterviewContextRow, actor: { userId: string; type: 'client' }) => Promise<void>,
  ): Promise<ClientSubmissionDetail> {
    const actor = this.client();
    const iv = await this.interviews.find(await this.access.tenantId(), id);
    if (!iv || iv.clientOrgId !== actor.orgId) throw InterviewErrors.notFound();
    const submissionId = iv.application.submission?.id;
    if (!submissionId) throw InterviewErrors.notFound();
    await change(iv, { userId: actor.userId, type: 'client' });
    return this.submissions.detail(submissionId);
  }

  /** The client's own round; an interviewer only their panels'. */
  private async visible(
    id: string,
    actor: ClientActor,
    viewer: InterviewViewer,
  ): Promise<InterviewContextRow> {
    const iv = await this.interviews.find(await this.access.tenantId(), id);
    if (!iv || iv.clientOrgId !== actor.orgId) throw InterviewErrors.notFound();
    const onPanel = iv.participants.some((p) => p.userId === actor.userId);
    if (viewer.feedback === 'own' && !viewer.manage && !onPanel) {
      throw InterviewErrors.notFound();
    }
    return iv;
  }

  private client(): ClientActor {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'client' || !actor.orgId) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return { ...actor, orgId: actor.orgId };
  }
}

function notFound(message: string): AppError {
  return new AppError(CommonErrorCode.NOT_FOUND, message, { status: HttpStatus.NOT_FOUND });
}
