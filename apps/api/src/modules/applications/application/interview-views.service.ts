import { Injectable } from '@nestjs/common';
import type {
  CandidateInterview,
  InterviewFeedbackItem,
  InterviewItem,
  InterviewMode,
  InterviewRecommendation,
  InterviewStatus,
  PersonRef,
} from '@recruit/contracts';
import { UserDirectory } from '../../auth';
import { currentScope } from '../../iam';
import { interviewMoves, storedSlots } from '../domain/interview-rules';
import type { InterviewRow } from '../infra/interviews.repository';

/** Who is looking, which decides the `can` flags. */
export interface InterviewViewer {
  userId: string;
  /** May schedule, reschedule, cancel and record outcomes (interviews.interview.manage). */
  manage: boolean;
  /** Scope of interviews.feedback.create: own = only rounds on their panel. */
  feedback: 'own' | 'org' | null;
}

/** A client user looking at interviews: their scopes decide what they see and may do. */
export function clientViewer(userId: string): InterviewViewer {
  const feedback = currentScope('interviews.feedback.create');
  return {
    userId,
    manage: currentScope('interviews.interview.manage') !== undefined,
    feedback: feedback === undefined ? null : feedback === 'own' ? 'own' : 'org',
  };
}

type FeedbackRow = InterviewRow['feedback'][number];

function scorecard(value: unknown): InterviewFeedbackItem['scorecard'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v: unknown) => {
    if (typeof v !== 'object' || v === null) return [];
    const { criterion, rating, note } = v as Record<string, unknown>;
    return typeof criterion === 'string' && typeof rating === 'number'
      ? [{ criterion, rating, note: typeof note === 'string' ? note : null }]
      : [];
  });
}

/** Builds interview responses, resolving the people on them in one batch. */
@Injectable()
export class InterviewViews {
  constructor(private readonly people: UserDirectory) {}

  async items(
    rows: InterviewRow[],
    viewer: InterviewViewer,
    now = new Date(),
  ): Promise<InterviewItem[]> {
    const people = await this.people.findMany(
      rows.flatMap((r) => [
        r.createdBy,
        ...r.participants.map((p) => p.userId),
        ...r.feedback.map((f) => f.userId),
      ]),
    );
    const person = (id: string): PersonRef | null => {
      const user = people.get(id);
      return user ? { id: user.id, fullName: user.fullName, email: user.email } : null;
    };
    return rows.map((r) => {
      const moves = interviewMoves(
        {
          status: r.status as InterviewStatus,
          start: r.scheduledStart,
          rescheduleRequestedAt: r.rescheduleRequestedAt,
        },
        now,
      );
      const onPanel = r.participants.some((p) => p.userId === viewer.userId);
      const mayGiveFeedback = viewer.feedback === 'org' || (viewer.feedback === 'own' && onPanel);
      return {
        id: r.id,
        applicationId: r.applicationId,
        roundNo: r.roundNo,
        title: r.title,
        mode: r.mode as InterviewMode,
        status: r.status as InterviewStatus,
        slots: r.status === 'proposed' ? storedSlots(r.proposedSlots) : [],
        start: r.scheduledStart?.toISOString() ?? null,
        end: r.scheduledEnd?.toISOString() ?? null,
        meetingLink: r.meetingLink,
        location: r.location,
        notes: r.notes,
        interviewers: r.participants.flatMap((p) => {
          const ref = person(p.userId);
          return ref ? [ref] : [];
        }),
        rescheduleRequest:
          r.rescheduleRequestedAt && r.rescheduleNote
            ? { note: r.rescheduleNote, at: r.rescheduleRequestedAt.toISOString() }
            : null,
        cancelReason: r.cancelReason,
        feedback: r.feedback.map((f) => this.feedback(f, person(f.userId))),
        createdBy: person(r.createdBy),
        createdAt: r.createdAt.toISOString(),
        version: r.version,
        can: {
          reschedule: viewer.manage && moves.reschedule,
          cancel: viewer.manage && moves.cancel,
          pickSlot: viewer.manage && moves.pickSlot,
          markOutcome: viewer.manage && moves.markOutcome,
          giveFeedback: mayGiveFeedback && moves.giveFeedback,
        },
      };
    });
  }

  feedback(f: FeedbackRow, by: PersonRef | null): InterviewFeedbackItem {
    return {
      id: f.id,
      by,
      rating: f.rating,
      recommendation: f.recommendation as InterviewRecommendation,
      scorecard: scorecard(f.scorecard),
      comments: f.comments,
      at: f.updatedAt.toISOString(),
    };
  }

  /** FR-CAN-13: the candidate's view. The panel, notes and feedback stay with us and the client. */
  forCandidate(
    rows: Omit<InterviewRow, 'participants' | 'feedback'>[],
    now = new Date(),
  ): CandidateInterview[] {
    return rows
      .filter((r) => r.status !== 'cancelled')
      .map((r) => {
        const moves = interviewMoves(
          {
            status: r.status as InterviewStatus,
            start: r.scheduledStart,
            rescheduleRequestedAt: r.rescheduleRequestedAt,
          },
          now,
        );
        return {
          id: r.id,
          roundNo: r.roundNo,
          title: r.title,
          mode: r.mode as InterviewMode,
          status: r.status as InterviewStatus,
          slots:
            r.status === 'proposed'
              ? storedSlots(r.proposedSlots).filter((s) => Date.parse(s.start) > now.getTime())
              : [],
          start: r.scheduledStart?.toISOString() ?? null,
          end: r.scheduledEnd?.toISOString() ?? null,
          meetingLink: r.status === 'scheduled' ? r.meetingLink : null,
          location: r.location,
          rescheduleRequested: r.rescheduleRequestedAt !== null && r.status === 'scheduled',
          version: r.version,
          can: { pickSlot: moves.pickSlot, requestReschedule: moves.requestReschedule },
        };
      });
  }
}
