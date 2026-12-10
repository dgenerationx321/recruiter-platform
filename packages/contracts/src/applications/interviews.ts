import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── Interviews (FR-CLI-09, FR-REC-16, FR-CAN-13) ──

export const INTERVIEW_MODES = ['video', 'phone', 'in_person'] as const;
export type InterviewMode = (typeof INTERVIEW_MODES)[number];
export const INTERVIEW_MODE_LABEL: Record<InterviewMode, string> = {
  video: 'Video call',
  phone: 'Phone call',
  in_person: 'In person',
};

/**
 * proposed: slots offered, the candidate (or we, for them) picks one. scheduled: a fixed time.
 * completed / no_show: the outcome once the time has passed. cancelled: called off.
 */
export const INTERVIEW_STATUSES = [
  'proposed',
  'scheduled',
  'completed',
  'no_show',
  'cancelled',
] as const;
export type InterviewStatus = (typeof INTERVIEW_STATUSES)[number];
export const INTERVIEW_STATUS_LABEL: Record<InterviewStatus, string> = {
  proposed: 'Slots proposed',
  scheduled: 'Scheduled',
  completed: 'Completed',
  no_show: 'No-show',
  cancelled: 'Cancelled',
};

export const INTERVIEW_RECOMMENDATIONS = ['strong_yes', 'yes', 'no', 'strong_no'] as const;
export type InterviewRecommendation = (typeof INTERVIEW_RECOMMENDATIONS)[number];
export const INTERVIEW_RECOMMENDATION_LABEL: Record<InterviewRecommendation, string> = {
  strong_yes: 'Strong yes',
  yes: 'Yes',
  no: 'No',
  strong_no: 'Strong no',
};

export const INTERVIEW_LIMITS = {
  slots: 5,
  interviewers: 6,
  titleChars: 80,
  notesChars: 1_000,
  noteChars: 500,
  linkChars: 500,
  locationChars: 300,
  minMinutes: 15,
  maxMinutes: 8 * 60,
  criteria: 8,
  criterionChars: 80,
  commentsChars: 2_000,
} as const;

const ulid = z.string().length(26);
const instant = z.iso.datetime({ offset: true });

/** One time window; stored UTC, shown in IST. */
export const InterviewSlotSchema = z.object({ start: instant, end: instant }).refine(
  (s) => {
    const minutes = (Date.parse(s.end) - Date.parse(s.start)) / 60_000;
    return minutes >= INTERVIEW_LIMITS.minMinutes && minutes <= INTERVIEW_LIMITS.maxMinutes;
  },
  `A slot runs ${INTERVIEW_LIMITS.minMinutes} minutes to ${INTERVIEW_LIMITS.maxMinutes / 60} hours`,
);
export type InterviewSlot = z.output<typeof InterviewSlotSchema>;

const slots = z
  .array(InterviewSlotSchema)
  .min(1, 'Add a time')
  .max(INTERVIEW_LIMITS.slots)
  .refine((s) => new Set(s.map((x) => Date.parse(x.start))).size === s.length, 'Each slot once');

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null);

/**
 * Schedule a round. One slot fixes the time; several are offered to the candidate, who picks.
 * In-person rounds need an address; video rounds take an optional meeting link.
 */
export const ScheduleInterviewRequestSchema = z
  .object({
    title: z.string().trim().min(2, 'Name the round').max(INTERVIEW_LIMITS.titleChars),
    mode: z.enum(INTERVIEW_MODES),
    slots,
    meetingLink: z
      .union([z.url({ protocol: /^https?$/ }).max(INTERVIEW_LIMITS.linkChars), z.literal('')])
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
    location: optionalText(INTERVIEW_LIMITS.locationChars),
    notes: optionalText(INTERVIEW_LIMITS.notesChars),
    /** Client users who will interview; they give the feedback. */
    interviewerIds: z
      .array(ulid)
      .max(INTERVIEW_LIMITS.interviewers)
      .refine((ids) => new Set(ids).size === ids.length, 'Each interviewer once')
      .default([]),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'in_person' && !v.location) {
      ctx.addIssue({ code: 'custom', path: ['location'], message: 'Add the address' });
    }
  });
export type ScheduleInterviewRequest = z.output<typeof ScheduleInterviewRequestSchema>;
export type ScheduleInterviewInput = z.input<typeof ScheduleInterviewRequestSchema>;

/** New time(s) for a proposed or scheduled round. */
export const RescheduleInterviewRequestSchema = z.object({
  slots,
  version: z.number().int().positive(),
});
export type RescheduleInterviewRequest = z.output<typeof RescheduleInterviewRequestSchema>;

export const CancelInterviewRequestSchema = z.object({
  reason: z.string().trim().min(3, 'Say why').max(INTERVIEW_LIMITS.noteChars),
  version: z.number().int().positive(),
});
export type CancelInterviewRequest = z.output<typeof CancelInterviewRequestSchema>;

/** After the time has passed: it happened, or the candidate did not turn up (FR-REC-16). */
export const InterviewOutcomeRequestSchema = z.object({
  outcome: z.enum(['completed', 'no_show']),
  version: z.number().int().positive(),
});
export type InterviewOutcomeRequest = z.output<typeof InterviewOutcomeRequestSchema>;

/** The candidate (or a recruiter for them) picks one of the proposed slots, by its start. */
export const PickInterviewSlotRequestSchema = z.object({
  start: instant,
  version: z.number().int().positive(),
});
export type PickInterviewSlotRequest = z.output<typeof PickInterviewSlotRequestSchema>;

/** FR-CAN-13: the candidate asks for another time. */
export const RequestRescheduleRequestSchema = z.object({
  note: z.string().trim().min(5, 'Say what times suit you').max(INTERVIEW_LIMITS.noteChars),
});
export type RequestRescheduleRequest = z.output<typeof RequestRescheduleRequestSchema>;

/** FR-CLI-09: an interviewer's scorecard. Sending it again replaces their earlier one. */
export const InterviewFeedbackRequestSchema = z.object({
  /** 1 (poor) to 5 (excellent). */
  rating: z.number().int().min(1).max(5),
  recommendation: z.enum(INTERVIEW_RECOMMENDATIONS),
  scorecard: z
    .array(
      z.object({
        criterion: z.string().trim().min(2).max(INTERVIEW_LIMITS.criterionChars),
        rating: z.number().int().min(1).max(5),
        note: optionalText(300),
      }),
    )
    .max(INTERVIEW_LIMITS.criteria)
    .default([]),
  comments: optionalText(INTERVIEW_LIMITS.commentsChars),
});
export type InterviewFeedbackRequest = z.output<typeof InterviewFeedbackRequestSchema>;
export type InterviewFeedbackInput = z.input<typeof InterviewFeedbackRequestSchema>;

// ── Responses ──

export interface InterviewFeedbackItem {
  id: string;
  by: PersonRef | null;
  rating: number;
  recommendation: InterviewRecommendation;
  scorecard: { criterion: string; rating: number; note: string | null }[];
  comments: string | null;
  at: string;
}

/** A round as our team and the client see it. */
export interface InterviewItem {
  id: string;
  applicationId: string;
  roundNo: number;
  title: string;
  mode: InterviewMode;
  status: InterviewStatus;
  /** The offered slots while proposed. */
  slots: InterviewSlot[];
  /** The fixed time, once scheduled. */
  start: string | null;
  end: string | null;
  meetingLink: string | null;
  location: string | null;
  notes: string | null;
  interviewers: PersonRef[];
  /** The candidate asked for another time and nobody has rescheduled yet. */
  rescheduleRequest: { note: string; at: string } | null;
  cancelReason: string | null;
  feedback: InterviewFeedbackItem[];
  createdBy: PersonRef | null;
  createdAt: string;
  version: number;
  can: {
    reschedule: boolean;
    cancel: boolean;
    pickSlot: boolean;
    markOutcome: boolean;
    giveFeedback: boolean;
  };
}

/** FR-CAN-13: a round as the candidate sees it. Interviewers and feedback stay internal. */
export interface CandidateInterview {
  id: string;
  roundNo: number;
  title: string;
  mode: InterviewMode;
  status: InterviewStatus;
  slots: InterviewSlot[];
  start: string | null;
  end: string | null;
  meetingLink: string | null;
  location: string | null;
  rescheduleRequested: boolean;
  version: number;
  can: { pickSlot: boolean; requestReschedule: boolean };
}

/** The client's interview list (and an interviewer's assigned rounds). */
export interface ClientInterviewListItem {
  id: string;
  submissionId: string;
  job: { id: string; title: string };
  candidate: { fullName: string | null; currentTitle: string | null };
  roundNo: number;
  title: string;
  mode: InterviewMode;
  status: InterviewStatus;
  start: string | null;
  end: string | null;
  /** The signed-in user is one of the interviewers. */
  mine: boolean;
  /** The signed-in user has sent their scorecard. */
  feedbackGiven: boolean;
}

export interface ClientInterviewDetail {
  interview: InterviewItem;
  submissionId: string;
  job: { id: string; title: string };
  candidate: {
    fullName: string | null;
    headline: string | null;
    currentTitle: string | null;
    currentCompany: string | null;
    totalExpMonths: number | null;
    skills: string[];
  };
  /** The signed-in user's own scorecard, if sent. */
  myFeedback: InterviewFeedbackItem | null;
}

export const ClientInterviewsQuerySchema = z.object({
  when: z.enum(['upcoming', 'past', 'all']).catch('upcoming').default('upcoming'),
});
export type ClientInterviewsQuery = z.output<typeof ClientInterviewsQuerySchema>;

// ── Calendar file (FR-CAN-13 "add to calendar") ──

const icsDate = (iso: string) =>
  new Date(iso)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');

const icsText = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** An iCalendar event for one scheduled round, for "Add to calendar". */
export function interviewIcs(input: {
  uid: string;
  title: string;
  start: string;
  end: string;
  location?: string | null;
  description?: string | null;
  now?: Date;
}): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Recruit Platform//Interviews//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${input.uid}@recruit-platform`,
    `DTSTAMP:${icsDate((input.now ?? new Date()).toISOString())}`,
    `DTSTART:${icsDate(input.start)}`,
    `DTEND:${icsDate(input.end)}`,
    `SUMMARY:${icsText(input.title)}`,
    ...(input.location ? [`LOCATION:${icsText(input.location)}`] : []),
    ...(input.description ? [`DESCRIPTION:${icsText(input.description)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}

export interface CalendarEvent {
  uid: string;
  title: string;
  start: string;
  end: string;
  location?: string | null;
  description?: string | null;
  /** Cancelled rounds stay in the feed so subscribed calendars remove them. */
  cancelled?: boolean;
  /** Bumped whenever the event changes, so calendars pick up the new version. */
  sequence?: number;
}

/** Fold lines at 75 octets (RFC 5545 §3.1), never splitting a character; apps reject longer. */
function fold(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    // Continuation lines start with a space, which counts towards their 75 octets.
    const limit = parts.length === 0 ? 75 : 74;
    if (bytes + size > limit) {
      parts.push(current);
      current = '';
      bytes = 0;
    }
    current += ch;
    bytes += size;
  }
  parts.push(current);
  return parts.join('\r\n ');
}

/** A subscribable calendar (FR-PLT-08): every round in one feed, refreshed by the calendar app. */
export function calendarIcs(name: string, events: CalendarEvent[], now = new Date()): string {
  const stamp = icsDate(now.toISOString());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Recruit Platform//Interviews//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`,
    'X-PUBLISHED-TTL:PT1H',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    ...events.flatMap((e) => [
      'BEGIN:VEVENT',
      `UID:${e.uid}@recruit-platform`,
      `DTSTAMP:${stamp}`,
      `SEQUENCE:${e.sequence ?? 0}`,
      `DTSTART:${icsDate(e.start)}`,
      `DTEND:${icsDate(e.end)}`,
      `SUMMARY:${icsText(e.title)}`,
      `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      ...(e.location ? [`LOCATION:${icsText(e.location)}`] : []),
      ...(e.description ? [`DESCRIPTION:${icsText(e.description)}`] : []),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Whether a personal calendar feed is set up; the link itself is shown only when created. */
export interface CalendarFeedStatus {
  active: boolean;
  createdAt: string | null;
  lastFetchedAt: string | null;
}

export interface CalendarFeedCreated {
  /** Secret: whoever has it can read the calendar. Shown once. */
  token: string;
}
