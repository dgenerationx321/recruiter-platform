import { Injectable } from '@nestjs/common';
import type {
  ApplicationCard,
  ClientSubmissionStatus,
  ConsentItem,
  ConsentStatus,
  SubmitReadiness,
  CallOutcome,
  QcCheck,
  QcStatus,
  ApplicationDetail,
  ApplicationHistoryItem,
  ApplicationSource,
  ApplicationStage,
  ApplicationStatus,
  MyApplication,
  PersonRef,
} from '@recruit/contracts';
import { consentNotice } from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import type { GateJob } from '../../jobs';
import { MasterRefs } from '../../masters';
import { candidateLabel, candidateTimeline } from '../domain/candidate-view';
import { canScheduleRound } from '../domain/interview-rules';
import { canMakeOffer } from '../domain/offer-rules';
import { allowedActions } from '../domain/stage-machine';
import type { ApplicationDetailRow, ApplicationRow } from '../infra/applications.repository';
import type { InterviewRow } from '../infra/interviews.repository';
import type { OfferRow } from '../infra/offers.repository';
import type { AccessRights } from './application-access.service';
import { InterviewViews } from './interview-views.service';
import { OfferViews } from './offer-views.service';

type CandidateRow = ApplicationRow & {
  history: { toStage: string; toStatus: string; createdAt: Date }[];
  consents: ConsentRow[];
  interviews: Omit<InterviewRow, 'participants' | 'feedback'>[];
  offer: OfferRow | null;
  joining: { joinedOn: Date | null; status: string } | null;
};

interface ConsentRow {
  id: string;
  status: string;
  requestedAt: Date;
  respondedAt: Date | null;
}

/** Consent names the real client: the candidate must know who will see the profile. */
function consentItem(c: ConsentRow, job: GateJob): ConsentItem {
  return {
    id: c.id,
    status: c.status as ConsentStatus,
    company: job.clientName,
    notice: consentNotice(job.clientName, job.title),
    requestedAt: c.requestedAt.toISOString(),
    respondedAt: c.respondedAt?.toISOString() ?? null,
  };
}

/** Builds application responses, resolving candidates, people and reasons in batches. */
@Injectable()
export class ApplicationViews {
  constructor(
    private readonly candidates: CandidateDirectory,
    private readonly people: UserDirectory,
    private readonly masters: MasterRefs,
    private readonly interviews: InterviewViews,
    private readonly offers: OfferViews,
  ) {}

  async cards(rows: ApplicationRow[]): Promise<ApplicationCard[]> {
    const cards = await this.candidates.cards(rows.map((r) => r.candidateId));
    return rows.flatMap((row) => {
      const candidate = cards.get(row.candidateId);
      return candidate ? [this.card(row, candidate)] : [];
    });
  }

  async detail(
    row: ApplicationDetailRow,
    job: GateJob,
    rights: AccessRights,
    submit: SubmitReadiness | null,
    actorId: string,
  ): Promise<ApplicationDetail> {
    const qc = row.qcReviews[0] ?? null;
    const [cards, people, reasons, interviews, offer] = await Promise.all([
      this.candidates.cards([row.candidateId]),
      this.people.findMany([
        ...row.history.flatMap((h) => (h.actorId ? [h.actorId] : [])),
        ...row.calls.map((c) => c.recruiterId),
        ...(qc ? [qc.requestedBy, ...(qc.screenerId ? [qc.screenerId] : [])] : []),
        ...(row.submission ? [row.submission.submittedBy] : []),
      ]),
      this.masters.resolve('reason-codes', [
        ...row.history.flatMap((h) => (h.reasonCodeId ? [h.reasonCodeId] : [])),
        ...(qc?.reasonCodeId ? [qc.reasonCodeId] : []),
      ]),
      this.interviews.items(row.interviews, {
        userId: actorId,
        manage: rights.interview,
        feedback: null,
      }),
      this.offers.build(row.offer, row.joining, {
        manage: rights.offer,
        appStatus: row.status as ApplicationStatus,
      }),
    ]);
    const candidate = cards.get(row.candidateId) ?? {
      id: row.candidateId,
      fullName: null,
      headline: null,
      currentTitle: null,
      currentCompany: null,
      totalExpMonths: null,
      expectedCtcPaise: null,
      noticeDays: null,
      location: null,
      skills: [],
    };
    const person = (id: string | null): PersonRef | null => {
      const user = id ? people.get(id) : undefined;
      return user ? { id: user.id, fullName: user.fullName, email: user.email } : null;
    };
    const state = { stage: row.stage as ApplicationStage, status: row.status as ApplicationStatus };
    return {
      ...this.card(row, candidate),
      job: { id: job.id, title: job.title, clientName: job.clientName },
      answers: row.answers.map((a) => ({
        questionId: a.questionId.toString(),
        prompt: a.prompt,
        answer: a.answer,
        passed: a.passed,
      })),
      history: row.history.map((h): ApplicationHistoryItem => ({
        id: h.id.toString(),
        fromStage: h.fromStage as ApplicationStage | null,
        toStage: h.toStage as ApplicationStage,
        fromStatus: h.fromStatus as ApplicationStatus | null,
        toStatus: h.toStatus as ApplicationStatus,
        reason: (() => {
          const ref = h.reasonCodeId ? reasons.get(h.reasonCodeId.toString()) : undefined;
          return ref ? { id: ref.id, name: ref.name } : null;
        })(),
        note: h.note,
        actor: person(h.actorId),
        actorType: h.actorType as ApplicationHistoryItem['actorType'],
        at: h.createdAt.toISOString(),
      })),
      calls: row.calls.map((c) => ({
        id: c.id,
        outcome: c.outcome as CallOutcome,
        currentCtcPaise: c.currentCtcPaise === null ? null : Number(c.currentCtcPaise),
        expectedCtcPaise: c.expectedCtcPaise === null ? null : Number(c.expectedCtcPaise),
        noticeDays: c.noticeDays,
        reasonForChange: c.reasonForChange,
        communicationRating: c.communicationRating,
        notes: c.notes,
        recruiter: person(c.recruiterId),
        calledAt: c.calledAt.toISOString(),
      })),
      qc: qc
        ? {
            id: qc.id,
            status: qc.status as QcStatus,
            note: qc.note,
            requestedBy: person(qc.requestedBy),
            requestedAt: qc.requestedAt.toISOString(),
            checklist: (qc.checklist ?? {}) as Partial<Record<QcCheck, boolean>>,
            comment: qc.comment,
            reason: (() => {
              const ref = qc.reasonCodeId ? reasons.get(qc.reasonCodeId.toString()) : undefined;
              return ref ? { id: ref.id, name: ref.name } : null;
            })(),
            screener: person(qc.screenerId),
            decidedAt: qc.decidedAt?.toISOString() ?? null,
          }
        : null,
      consent: row.consents[0] ? consentItem(row.consents[0], job) : null,
      submission: row.submission
        ? {
            id: row.submission.id,
            summary: row.submission.summary,
            keyPoints: Array.isArray(row.submission.keyPoints)
              ? row.submission.keyPoints.filter((k): k is string => typeof k === 'string')
              : [],
            clientStatus: row.submission.clientStatus as ClientSubmissionStatus,
            clientFeedback: row.submission.clientFeedback,
            submittedBy: person(row.submission.submittedBy),
            submittedAt: row.submission.createdAt.toISOString(),
            decidedAt: row.submission.decidedAt?.toISOString() ?? null,
          }
        : null,
      submit,
      interviews,
      offer: offer.offer,
      joining: offer.joining,
      can: {
        ...allowedActions(state, { rights, jobOpen: job.open }),
        makeOffer:
          rights.offer &&
          job.open &&
          canMakeOffer({
            ...state,
            clientStatus:
              (row.submission?.clientStatus as ClientSubmissionStatus | undefined) ?? null,
            hasOffer: row.offer !== null,
          }),
        scheduleInterview:
          rights.interview &&
          job.open &&
          canScheduleRound({
            ...state,
            clientStatus:
              (row.submission?.clientStatus as ClientSubmissionStatus | undefined) ?? null,
          }),
        requestConsent:
          rights.move &&
          job.open &&
          state.status === 'active' &&
          (state.stage === 'l1_done' || state.stage === 'qc_passed') &&
          !['pending', 'accepted'].includes(row.consents[0]?.status ?? ''),
        submit: rights.submit && submit?.ready === true,
        logCall: rights.move && job.open && state.status === 'active',
        requestQc:
          rights.move &&
          job.open &&
          state.status === 'active' &&
          (state.stage === 'l1_done' || state.stage === 'consent_pending') &&
          qc?.status !== 'pending',
        decideQc: rights.decideQc && qc?.status === 'pending' && state.status === 'active',
      },
    };
  }

  /** FR-CAN-07: the candidate's tracker. Internal stages, reasons and notes stay private. */
  mine(rows: CandidateRow[], jobs: Map<string, GateJob>, now = new Date()): MyApplication[] {
    return rows.flatMap((row) => {
      const job = jobs.get(row.jobId);
      if (!job) return [];
      const stage = row.stage as ApplicationStage;
      const status = row.status as ApplicationStatus;
      const consent = row.consents[0] ? consentItem(row.consents[0], job) : null;
      const base = candidateLabel(stage, status, row.lastStageChangeAt, now);
      const interviews =
        status === 'active' ? this.interviews.forCandidate(row.interviews, now) : [];
      // An unanswered consent request, or interview times to pick, is what the candidate has to do.
      const { label, state } =
        consent?.status === 'pending' && base.state !== 'closed'
          ? { label: 'Action needed: approve sharing', state: 'action_needed' as const }
          : interviews.some((i) => i.can.pickSlot && i.slots.length > 0)
            ? { label: 'Action needed: pick an interview time', state: 'action_needed' as const }
            : interviews.some(
                  (i) => i.status === 'scheduled' && i.end && Date.parse(i.end) > now.getTime(),
                )
              ? { label: 'Interview scheduled', state: 'active' as const }
              : base;
      return [
        {
          id: row.id,
          job: {
            id: job.id,
            slug: job.slug,
            title: job.title,
            company: job.publicCompany,
            locations: job.locations,
            workMode: job.workMode,
            employmentType: job.employmentType,
            open: job.onBoard,
          },
          label,
          state,
          appliedAt: row.appliedAt.toISOString(),
          updatedAt: row.lastStageChangeAt.toISOString(),
          timeline: candidateTimeline(
            row.history.map((h) => ({
              toStage: h.toStage as ApplicationStage,
              toStatus: h.toStatus as ApplicationStatus,
              at: h.createdAt,
            })),
            now,
          ),
          // Offered whenever the label reads as open, so a rejection still inside its notice
          // delay is not given away by a missing button (withdrawing it changes nothing).
          canWithdraw: state !== 'closed',
          consent,
          interviews,
          offer: this.offers.forCandidate(row.offer, row.joining, row.status),
        },
      ];
    });
  }

  private card(row: ApplicationRow, candidate: ApplicationCard['candidate']): ApplicationCard {
    return {
      id: row.id,
      jobId: row.jobId,
      candidate,
      source: row.source as ApplicationSource,
      stage: row.stage as ApplicationStage,
      status: row.status as ApplicationStatus,
      knockoutFailed: row.knockoutFailed,
      score: row.aiScore,
      bucket: row.aiBucket as ApplicationCard['bucket'],
      appliedAt: row.appliedAt.toISOString(),
      lastStageChangeAt: row.lastStageChangeAt.toISOString(),
      version: row.version,
    };
  }
}
