import { Injectable } from '@nestjs/common';
import {
  type ApplicationStage,
  type ApplicationStatus,
  type CancelInterviewRequest,
  type ClientSubmissionStatus,
  type InterviewFeedbackRequest,
  type InterviewOutcomeRequest,
  type InterviewStatus,
  newId,
  type PickInterviewSlotRequest,
  type RescheduleInterviewRequest,
  type ScheduleInterviewRequest,
} from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import {
  canScheduleRound,
  type InterviewMove,
  interviewMoves,
  slotsProblem,
  storedSlots,
  timesFrom,
} from '../domain/interview-rules';
import { InterviewErrors } from '../domain/interview-errors';
import type { ApplicationRow } from '../infra/applications.repository';
import { ApplicationsRepository } from '../infra/applications.repository';
import { type InterviewContextRow, InterviewsRepository } from '../infra/interviews.repository';
import { ApplicationMover } from './application-mover.service';

export interface InterviewActor {
  userId: string;
  type: 'internal' | 'client' | 'candidate';
}

const MOVE_MESSAGE: Record<InterviewMove, string> = {
  reschedule: 'Only a proposed or scheduled round can be rescheduled',
  cancel: 'Only a proposed or scheduled round can be cancelled',
  pickSlot: 'A time has already been fixed for this round',
  markOutcome: 'Record the outcome once the interview time has started',
  giveFeedback: 'Feedback opens once the interview time has started',
  requestReschedule: 'You can ask for another time only before a scheduled interview',
};

/**
 * Every change to an interview round (FR-CLI-09, FR-REC-16, FR-CAN-13), whoever makes it. The
 * callers check who may act; this service checks what the round allows and writes the change,
 * its audit entry and its event together.
 */
@Injectable()
export class InterviewWorkflow {
  constructor(
    private readonly interviews: InterviewsRepository,
    private readonly applications: ApplicationsRepository,
    private readonly mover: ApplicationMover,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /** A new round. The first one moves the application to "Interview". */
  async schedule(
    app: ApplicationRow,
    clientStatus: ClientSubmissionStatus | null,
    input: ScheduleInterviewRequest,
    actor: InterviewActor,
  ): Promise<string> {
    const allowed = canScheduleRound({
      stage: app.stage as ApplicationStage,
      status: app.status as ApplicationStatus,
      clientStatus,
    });
    if (!allowed) {
      throw InterviewErrors.notNow('Interviews are set up once the client has shortlisted');
    }
    this.checkSlots(input.slots);
    await this.checkInterviewers(input.interviewerIds, app.clientOrgId);
    const times = timesFrom(input.slots);
    const id = newId();

    try {
      await this.applications.transaction(async (tx) => {
        const roundNo = await this.interviews.nextRound(app.id, tx);
        await this.interviews.create(
          {
            id,
            orgId: app.orgId,
            applicationId: app.id,
            jobId: app.jobId,
            candidateId: app.candidateId,
            clientOrgId: app.clientOrgId,
            roundNo,
            title: input.title,
            mode: input.mode,
            status: times.status,
            proposedSlots: times.proposed ?? Prisma.DbNull,
            scheduledStart: times.start,
            scheduledEnd: times.end,
            meetingLink: input.meetingLink,
            location: input.location,
            notes: input.notes,
            createdBy: actor.userId,
            createdByType: actor.type,
          },
          input.interviewerIds,
          tx,
        );
        if (app.stage === 'client_shortlisted') {
          await this.mover.advance(
            app,
            'interview',
            { userId: actor.userId, type: actor.type },
            { note: `Interview round ${roundNo}: ${input.title}` },
            tx,
          );
        }
        await this.audit.record(
          {
            action: 'interviews.interview.created',
            entityType: 'interview',
            entityId: id,
            orgId: app.orgId,
            actorId: actor.userId,
            after: {
              applicationId: app.id,
              roundNo,
              status: times.status,
              interviewerIds: input.interviewerIds,
            },
          },
          tx,
        );
        await this.outbox.enqueue(tx, {
          type: 'interview.scheduled',
          aggregateType: 'interview',
          aggregateId: id,
          payload: { v: 1, interviewId: id, kind: times.status },
        });
      });
    } catch (error) {
      // Two rounds set up at the same moment would share a number.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw InterviewErrors.versionConflict();
      }
      throw error;
    }
    return id;
  }

  async reschedule(
    iv: InterviewContextRow,
    input: RescheduleInterviewRequest,
    actor: InterviewActor,
  ): Promise<void> {
    this.require(iv, 'reschedule');
    this.checkSlots(input.slots);
    const times = timesFrom(input.slots);
    await this.change(iv, input.version, actor, {
      data: {
        status: times.status,
        proposedSlots: times.proposed ?? Prisma.DbNull,
        scheduledStart: times.start,
        scheduledEnd: times.end,
        rescheduleNote: null,
        rescheduleRequestedAt: null,
      },
      action: 'interviews.interview.rescheduled',
      after: { status: times.status, start: times.start?.toISOString() ?? null },
      event: { type: 'interview.scheduled', kind: 'rescheduled' },
    });
  }

  async cancel(
    iv: InterviewContextRow,
    input: CancelInterviewRequest,
    actor: InterviewActor,
  ): Promise<void> {
    this.require(iv, 'cancel');
    await this.change(iv, input.version, actor, {
      data: { status: 'cancelled', cancelReason: input.reason },
      action: 'interviews.interview.cancelled',
      after: { status: 'cancelled', reason: input.reason },
      event: { type: 'interview.cancelled' },
    });
  }

  /** FR-REC-16: it happened, or the candidate did not turn up. */
  async outcome(
    iv: InterviewContextRow,
    input: InterviewOutcomeRequest,
    actor: InterviewActor,
  ): Promise<void> {
    this.require(iv, 'markOutcome');
    await this.change(iv, input.version, actor, {
      data: { status: input.outcome, outcomeAt: new Date() },
      action: `interviews.interview.${input.outcome}`,
      after: { status: input.outcome },
    });
  }

  /** One of the offered slots becomes the time. */
  async pickSlot(
    iv: InterviewContextRow,
    input: PickInterviewSlotRequest,
    actor: InterviewActor,
  ): Promise<void> {
    this.require(iv, 'pickSlot');
    const wanted = Date.parse(input.start);
    const slot = storedSlots(iv.proposedSlots).find((s) => Date.parse(s.start) === wanted);
    if (!slot) throw InterviewErrors.invalid('start', 'Pick one of the offered times');
    if (wanted <= Date.now()) throw InterviewErrors.invalid('start', 'That time has passed');
    await this.change(iv, input.version, actor, {
      data: {
        status: 'scheduled',
        proposedSlots: Prisma.DbNull,
        scheduledStart: new Date(slot.start),
        scheduledEnd: new Date(slot.end),
      },
      action: 'interviews.interview.slot_picked',
      after: { status: 'scheduled', start: slot.start },
      event: { type: 'interview.scheduled', kind: 'slot_picked' },
    });
  }

  /** FR-CAN-13: the candidate asks for another time; the round keeps its time until moved. */
  async requestReschedule(iv: InterviewContextRow, note: string, actor: InterviewActor) {
    this.require(iv, 'requestReschedule');
    await this.applications.transaction(async (tx) => {
      if (!(await this.interviews.requestReschedule(iv.id, note, tx))) {
        throw InterviewErrors.notNow('You have already asked for another time');
      }
      await this.audit.record(
        {
          action: 'interviews.interview.reschedule_requested',
          entityType: 'interview',
          entityId: iv.id,
          orgId: iv.orgId,
          actorId: actor.userId,
          after: { note },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'interview.reschedule_requested',
        aggregateType: 'interview',
        aggregateId: iv.id,
        payload: { v: 1, interviewId: iv.id },
      });
    });
  }

  /** FR-CLI-09: a scorecard. The first one marks a scheduled round as completed. */
  async feedback(
    iv: InterviewContextRow,
    input: InterviewFeedbackRequest,
    actor: InterviewActor,
  ): Promise<void> {
    this.require(iv, 'giveFeedback');
    await this.applications.transaction(async (tx) => {
      const saved = await this.interviews.upsertFeedback(
        {
          id: newId(),
          interviewId: iv.id,
          userId: actor.userId,
          rating: input.rating,
          recommendation: input.recommendation,
          scorecard: input.scorecard,
          comments: input.comments,
        },
        tx,
      );
      if (iv.status === 'scheduled') {
        await this.interviews.updateIfVersion(
          iv.id,
          iv.version,
          { status: 'completed', outcomeAt: new Date(), updatedBy: actor.userId },
          tx,
        );
      }
      await this.audit.record(
        {
          action: 'interviews.feedback.saved',
          entityType: 'interview',
          entityId: iv.id,
          orgId: iv.orgId,
          actorId: actor.userId,
          after: { rating: input.rating, recommendation: input.recommendation },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'interview.feedback_added',
        aggregateType: 'interview',
        aggregateId: iv.id,
        payload: { v: 1, interviewId: iv.id, feedbackId: saved.id },
      });
    });
  }

  private require(iv: InterviewContextRow, move: InterviewMove): void {
    const moves = interviewMoves(
      {
        status: iv.status as InterviewStatus,
        start: iv.scheduledStart,
        rescheduleRequestedAt: iv.rescheduleRequestedAt,
      },
      new Date(),
    );
    if (!moves[move]) throw InterviewErrors.notNow(MOVE_MESSAGE[move]);
  }

  private checkSlots(slots: RescheduleInterviewRequest['slots']): void {
    const problem = slotsProblem(slots, new Date());
    if (problem) throw InterviewErrors.invalid('slots', problem);
  }

  /** The panel is people from the client's own company who can sign in. */
  private async checkInterviewers(ids: string[], clientOrgId: string): Promise<void> {
    if (ids.length === 0) return;
    const people = await this.people.findMany(ids);
    const ok = ids.every((id) => {
      const p = people.get(id);
      return p?.userType === 'client' && p.orgId === clientOrgId && p.status === 'active';
    });
    if (!ok) {
      throw InterviewErrors.invalid('interviewerIds', 'Choose interviewers from the client team');
    }
  }

  private async change(
    iv: InterviewContextRow,
    version: number,
    actor: InterviewActor,
    change: {
      data: Prisma.InterviewUncheckedUpdateManyInput;
      action: string;
      after: Prisma.InputJsonObject;
      event?:
        | { type: 'interview.scheduled'; kind: 'rescheduled' | 'slot_picked' }
        | { type: 'interview.cancelled' };
    },
  ): Promise<void> {
    await this.applications.transaction(async (tx) => {
      const ok = await this.interviews.updateIfVersion(
        iv.id,
        version,
        { ...change.data, updatedBy: actor.userId },
        tx,
      );
      if (!ok) throw InterviewErrors.versionConflict();
      await this.audit.record(
        {
          action: change.action,
          entityType: 'interview',
          entityId: iv.id,
          orgId: iv.orgId,
          actorId: actor.userId,
          before: { status: iv.status, start: iv.scheduledStart?.toISOString() ?? null },
          after: change.after,
        },
        tx,
      );
      if (change.event?.type === 'interview.scheduled') {
        await this.outbox.enqueue(tx, {
          type: 'interview.scheduled',
          aggregateType: 'interview',
          aggregateId: iv.id,
          payload: { v: 1, interviewId: iv.id, kind: change.event.kind },
        });
      } else if (change.event?.type === 'interview.cancelled') {
        await this.outbox.enqueue(tx, {
          type: 'interview.cancelled',
          aggregateType: 'interview',
          aggregateId: iv.id,
          payload: { v: 1, interviewId: iv.id },
        });
      }
    });
  }
}
