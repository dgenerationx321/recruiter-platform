import type {
  ApplicationStage,
  ApplicationStatus,
  ClientSubmissionStatus,
  InterviewSlot,
  InterviewStatus,
} from '@recruit/contracts';

/**
 * Interview rules (FR-CLI-09, FR-REC-16, FR-CAN-13). A round can be set up once the client has
 * shortlisted the profile; the first one moves the application to "Interview".
 */

export const INTERVIEW_STAGES: readonly ApplicationStage[] = ['client_shortlisted', 'interview'];

export interface InterviewState {
  status: InterviewStatus;
  start: Date | null;
  rescheduleRequestedAt: Date | null;
}

/** May a new round be set up for this application now? */
export function canScheduleRound(app: {
  stage: ApplicationStage;
  status: ApplicationStatus;
  clientStatus: ClientSubmissionStatus | null;
}): boolean {
  return (
    app.status === 'active' &&
    INTERVIEW_STAGES.includes(app.stage) &&
    app.clientStatus === 'shortlisted'
  );
}

const open = (s: InterviewStatus) => s === 'proposed' || s === 'scheduled';
const started = (i: InterviewState, now: Date) =>
  i.status === 'scheduled' && i.start !== null && i.start.getTime() <= now.getTime();

/** What can happen to a round now, before asking who is acting. */
export function interviewMoves(i: InterviewState, now: Date) {
  return {
    reschedule: open(i.status),
    cancel: open(i.status),
    pickSlot: i.status === 'proposed',
    markOutcome: started(i, now),
    giveFeedback: started(i, now) || i.status === 'completed',
    requestReschedule:
      i.status === 'scheduled' &&
      i.start !== null &&
      i.start.getTime() > now.getTime() &&
      i.rescheduleRequestedAt === null,
  };
}

export type InterviewMove = keyof ReturnType<typeof interviewMoves>;

/** Offered times must all be ahead of us; null when they are. */
export function slotsProblem(slots: InterviewSlot[], now: Date): string | null {
  return slots.some((s) => Date.parse(s.start) <= now.getTime())
    ? 'Pick times in the future'
    : null;
}

/** One slot fixes the time; several are offered for the candidate to pick from. */
export function timesFrom(slots: InterviewSlot[]): {
  status: 'proposed' | 'scheduled';
  start: Date | null;
  end: Date | null;
  proposed: InterviewSlot[] | null;
} {
  const sorted = [...slots].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const [only] = sorted;
  if (sorted.length === 1 && only) {
    return {
      status: 'scheduled',
      start: new Date(only.start),
      end: new Date(only.end),
      proposed: null,
    };
  }
  return { status: 'proposed', start: null, end: null, proposed: sorted };
}

/** Reads the stored proposed slots, dropping anything malformed. */
export function storedSlots(value: unknown): InterviewSlot[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v: unknown) => {
    if (typeof v !== 'object' || v === null) return [];
    const { start, end } = v as { start?: unknown; end?: unknown };
    return typeof start === 'string' && typeof end === 'string' ? [{ start, end }] : [];
  });
}
