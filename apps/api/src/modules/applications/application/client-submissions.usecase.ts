import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ApplicationCandidate,
  type ApplicationStage,
  type ApplicationStatus,
  CLIENT_DECISION_FROM,
  CLIENT_DECISION_RESULT,
  type ClientDecisionRequest,
  type ClientSubmissionDetail,
  type ClientSubmissionItem,
  type ClientSubmissionStatus,
  CommonErrorCode,
} from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { currentScope } from '../../iam';
import { MasterRefs } from '../../masters';
import { ApplicationErrors } from '../domain/application-errors';
import { canScheduleRound } from '../domain/interview-rules';
import { canMakeOffer } from '../domain/offer-rules';
import { ApplicationsRepository } from '../infra/applications.repository';
import { InterviewsRepository } from '../infra/interviews.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationMover } from './application-mover.service';
import { clientViewer, InterviewViews } from './interview-views.service';
import { OfferViews } from './offer-views.service';

type Row = Awaited<ReturnType<ApplicationsRepository['clientSubmissions']>>[number];

const paise = (v: bigint | null) => (v === null ? null : Number(v));
const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Submission not found', { status: HttpStatus.NOT_FOUND });

/**
 * The client's side of submissions (FR-CLI-06, FR-CLI-07): only profiles sent to them, contact
 * details masked until they shortlist, and a decision with a reason when rejecting.
 */
@Injectable()
export class ClientSubmissionsUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly access: ApplicationAccess,
    private readonly candidates: CandidateDirectory,
    private readonly mover: ApplicationMover,
    private readonly masters: MasterRefs,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly interviews: InterviewsRepository,
    private readonly interviewViews: InterviewViews,
    private readonly offerViews: OfferViews,
  ) {}

  async list(jobId: string): Promise<ClientSubmissionItem[]> {
    const actor = this.client();
    const rows = await this.repository.clientSubmissions(
      await this.access.tenantId(),
      actor.orgId,
      { jobId, applicationIds: await this.panelScope(actor.userId) },
    );
    const cards = await this.candidates.cards(rows.map((r) => r.candidateId));
    return rows.map((r) => this.item(r, cards.get(r.candidateId)));
  }

  async detail(id: string): Promise<ClientSubmissionDetail> {
    const actor = this.client();
    const [row] = await this.repository.clientSubmissions(
      await this.access.tenantId(),
      actor.orgId,
      { id, applicationIds: await this.panelScope(actor.userId) },
    );
    if (!row) throw notFound();
    const viewer = clientViewer(actor.userId);
    const manageOffer = currentScope('offers.offer.manage') !== undefined;
    const appStatus = row.application.status as ApplicationStatus;
    const [cards, profile, interviews, offer] = await Promise.all([
      this.candidates.cards([row.candidateId]),
      this.candidates.profile(row.candidateId),
      this.interviewViews.items(row.application.interviews, viewer),
      currentScope('offers.offer.read') === undefined
        ? Promise.resolve({ offer: null, joining: null })
        : this.offerViews.build(row.application.offer, row.application.joining, {
            manage: manageOffer,
            appStatus,
          }),
    ]);
    const status = row.clientStatus as ClientSubmissionStatus;
    let contact: ClientSubmissionDetail['contact'] = null;
    // Interviewers never see contact details (docs/prd.md §3.3).
    if (status === 'shortlisted' && currentScope('candidates.contact.reveal') !== undefined) {
      contact = await this.candidates.contact(row.candidateId);
      // A sensitive read: every view of the contact details is logged.
      await this.audit.record({
        action: 'candidates.contact.viewed_by_client',
        entityType: 'candidate',
        entityId: row.candidateId,
        orgId: row.orgId,
        after: { submissionId: row.id },
      });
    }
    return {
      ...this.item(row, cards.get(row.candidateId)),
      experiences: (profile?.experiences ?? []).map((e) => ({
        title: e.title,
        company: e.company,
        startMonth: e.startMonth,
        endMonth: e.endMonth,
        isCurrent: e.isCurrent,
      })),
      educations: (profile?.educations ?? []).map((e) => ({
        degree: e.degree,
        institution: e.institution,
        endYear: e.endYear,
      })),
      contact,
      interviews,
      offer: offer.offer,
      joining: offer.joining,
      can: {
        decide:
          currentScope('submissions.submission.decide') === undefined
            ? []
            : [...CLIENT_DECISION_FROM[status]],
        makeOffer:
          manageOffer &&
          canMakeOffer({
            stage: row.application.stage as ApplicationStage,
            status: appStatus,
            clientStatus: status,
            hasOffer: row.application.offer !== null,
          }),
        scheduleInterview:
          viewer.manage &&
          canScheduleRound({
            stage: row.application.stage as ApplicationStage,
            status: row.application.status as ApplicationStatus,
            clientStatus: status,
          }),
      },
    };
  }

  async decide(id: string, input: ClientDecisionRequest): Promise<ClientSubmissionDetail> {
    const actor = this.client();
    const [row] = await this.repository.clientSubmissions(
      await this.access.tenantId(),
      actor.orgId,
      { id },
    );
    if (!row) throw notFound();
    const from = row.clientStatus as ClientSubmissionStatus;
    if (!CLIENT_DECISION_FROM[from].includes(input.decision)) {
      throw new AppError(
        'SUBMISSION_INVALID_DECISION',
        `A ${from.replace('_', ' ')} profile cannot be decided that way`,
        {
          status: HttpStatus.CONFLICT,
        },
      );
    }
    let reasonCodeId: bigint | null = null;
    if (input.decision === 'reject') {
      const ref = input.reasonId
        ? (await this.masters.resolve('reason-codes', [input.reasonId])).get(input.reasonId)
        : undefined;
      if (!ref?.isActive || ref.category !== 'client_rejection') throw ApplicationErrors.reason();
      reasonCodeId = BigInt(ref.id);
    }
    const to = CLIENT_DECISION_RESULT[input.decision];
    const now = new Date();

    await this.repository.transaction(async (tx) => {
      const ok = await this.repository.decideSubmission(
        row.id,
        input.version,
        {
          clientStatus: to,
          clientReasonCodeId: reasonCodeId,
          clientFeedback: input.feedback,
          decidedBy: actor.userId,
          decidedAt: now,
          ...(to === 'shortlisted' ? { contactRevealedAt: now } : {}),
        },
        tx,
      );
      if (!ok) {
        throw new AppError(
          CommonErrorCode.CONFLICT,
          'Someone decided on this profile first. Reload.',
          {
            status: HttpStatus.CONFLICT,
          },
        );
      }
      const app = await this.repository.find(row.orgId, row.applicationId, tx);
      if (!app) throw notFound();
      if (to === 'shortlisted' && app.status === 'active' && app.stage === 'submitted') {
        await this.mover.advance(
          app,
          'client_shortlisted',
          { userId: actor.userId, type: 'client' },
          { note: input.feedback },
          tx,
        );
      }
      if (
        to === 'rejected' &&
        reasonCodeId &&
        (app.status === 'active' || app.status === 'on_hold')
      ) {
        await this.mover.rejectByClient(app, actor.userId, reasonCodeId, input.feedback, tx);
      }
      await this.audit.record(
        {
          action: `submissions.submission.${input.decision}`,
          entityType: 'submission',
          entityId: row.id,
          orgId: row.orgId,
          before: { clientStatus: from },
          after: {
            clientStatus: to,
            ...(reasonCodeId ? { reasonCodeId: reasonCodeId.toString() } : {}),
          },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'submission.decided',
        aggregateType: 'submission',
        aggregateId: row.id,
        payload: { v: 1, submissionId: row.id, status: to },
      });
    });
    return this.detail(id);
  }

  /** An interviewer (own scope) sees only the profiles on their panels. */
  private async panelScope(userId: string): Promise<string[] | undefined> {
    return currentScope('submissions.submission.read') === 'own'
      ? this.interviews.applicationIdsFor(userId)
      : undefined;
  }

  private client(): RequestActor & { orgId: string } {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'client' || !actor.orgId) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return { ...actor, orgId: actor.orgId };
  }

  private item(row: Row, card: ApplicationCandidate | undefined): ClientSubmissionItem {
    const call = row.application.calls[0];
    const bucket = row.application.aiBucket as 'strong' | 'possible' | 'weak' | null;
    return {
      id: row.id,
      jobId: row.jobId,
      applicationId: row.applicationId,
      candidate: {
        fullName: card?.fullName ?? null,
        headline: card?.headline ?? null,
        currentTitle: card?.currentTitle ?? null,
        currentCompany: card?.currentCompany ?? null,
        totalExpMonths: card?.totalExpMonths ?? null,
        location: card?.location ?? null,
        skills: card?.skills ?? [],
      },
      currentCtcPaise: paise(call?.currentCtcPaise ?? null),
      expectedCtcPaise: paise(call?.expectedCtcPaise ?? null) ?? card?.expectedCtcPaise ?? null,
      noticeDays: call?.noticeDays ?? card?.noticeDays ?? null,
      summary: row.summary,
      keyPoints: Array.isArray(row.keyPoints)
        ? row.keyPoints.filter((k): k is string => typeof k === 'string')
        : [],
      aiFit: bucket ? { bucket, summary: row.application.screening?.summary ?? null } : null,
      status: row.clientStatus as ClientSubmissionStatus,
      feedback: row.clientFeedback,
      submittedAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      version: row.version,
    };
  }
}
