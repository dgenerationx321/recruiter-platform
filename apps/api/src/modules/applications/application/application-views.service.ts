import { Injectable } from '@nestjs/common';
import type {
  ApplicationCard,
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
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import type { GateJob } from '../../jobs';
import { MasterRefs } from '../../masters';
import { candidateLabel, candidateTimeline } from '../domain/candidate-view';
import { allowedActions, type MachineRights } from '../domain/stage-machine';
import type { ApplicationDetailRow, ApplicationRow } from '../infra/applications.repository';

type CandidateRow = ApplicationRow & {
  history: { toStage: string; toStatus: string; createdAt: Date }[];
};

/** Builds application responses, resolving candidates, people and reasons in batches. */
@Injectable()
export class ApplicationViews {
  constructor(
    private readonly candidates: CandidateDirectory,
    private readonly people: UserDirectory,
    private readonly masters: MasterRefs,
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
    rights: MachineRights & { decideQc: boolean },
  ): Promise<ApplicationDetail> {
    const qc = row.qcReviews[0] ?? null;
    const [cards, people, reasons] = await Promise.all([
      this.candidates.cards([row.candidateId]),
      this.people.findMany([
        ...row.history.flatMap((h) => (h.actorId ? [h.actorId] : [])),
        ...row.calls.map((c) => c.recruiterId),
        ...(qc ? [qc.requestedBy, ...(qc.screenerId ? [qc.screenerId] : [])] : []),
      ]),
      this.masters.resolve('reason-codes', [
        ...row.history.flatMap((h) => (h.reasonCodeId ? [h.reasonCodeId] : [])),
        ...(qc?.reasonCodeId ? [qc.reasonCodeId] : []),
      ]),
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
      can: {
        ...allowedActions(state, { rights, jobOpen: job.open }),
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
      const { label, state } = candidateLabel(stage, status, row.lastStageChangeAt, now);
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
