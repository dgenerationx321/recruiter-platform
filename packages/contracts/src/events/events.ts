import { z } from 'zod';

/**
 * Domain events published through the outbox (docs/lld-api.md §11.5). Payloads carry IDs and a
 * version only, never PII; consumers load what they need.
 */
export const EventSchemas = {
  'auth.otp_requested': z.object({ v: z.literal(1), challengeId: z.string() }),
  'auth.password_reset_requested': z.object({ v: z.literal(1), challengeId: z.string() }),
  'iam.user_invited': z.object({ v: z.literal(1), challengeId: z.string() }),
  'job.submitted_for_approval': z.object({ v: z.literal(1), jobId: z.string() }),
  'job.published': z.object({ v: z.literal(1), jobId: z.string() }),
  'job.status_changed': z.object({
    v: z.literal(1),
    jobId: z.string(),
    from: z.string().nullable(),
    to: z.string(),
  }),
  /** Content, visibility or assignments changed; consumers re-read the job. */
  'job.updated': z.object({ v: z.literal(1), jobId: z.string() }),
  'candidate.created': z.object({ v: z.literal(1), candidateId: z.string() }),
  /** Profile, visibility or documents changed; consumers re-read the candidate. */
  'candidate.updated': z.object({ v: z.literal(1), candidateId: z.string() }),
  'resume.uploaded': z.object({ v: z.literal(1), documentId: z.string(), candidateId: z.string() }),
  'resume.parsed': z.object({ v: z.literal(1), documentId: z.string(), candidateId: z.string() }),
  /** A bulk import was uploaded; the worker reads the file and adds the candidates. */
  'import.requested': z.object({ v: z.literal(1), importId: z.string() }),
  /** Someone asked for a spreadsheet (FR-PLT-07); the worker builds and stores it. */
  'export.requested': z.object({ v: z.literal(1), exportId: z.string() }),
  'application.created': z.object({
    v: z.literal(1),
    applicationId: z.string(),
    jobId: z.string(),
    candidateId: z.string(),
  }),
  /** Someone asked for a fresh AI rubric (the job's text changed, or the first one failed). */
  'rubric.requested': z.object({ v: z.literal(1), jobId: z.string() }),
  /** Score (or score again) one application against the job's locked rubric. */
  'screening.requested': z.object({ v: z.literal(1), applicationId: z.string() }),
  'screening.completed': z.object({ v: z.literal(1), applicationId: z.string() }),
  /** Ask the candidate to approve sharing with the client (email arrives with communications). */
  'consent.requested': z.object({ v: z.literal(1), consentId: z.string() }),
  'consent.responded': z.object({ v: z.literal(1), consentId: z.string(), status: z.string() }),
  'submission.created': z.object({ v: z.literal(1), submissionId: z.string() }),
  'submission.decided': z.object({ v: z.literal(1), submissionId: z.string(), status: z.string() }),
  /** A round was proposed, scheduled or moved to a new time. */
  'interview.scheduled': z.object({
    v: z.literal(1),
    interviewId: z.string(),
    kind: z.enum(['proposed', 'scheduled', 'rescheduled', 'slot_picked']),
  }),
  'interview.cancelled': z.object({ v: z.literal(1), interviewId: z.string() }),
  'interview.reschedule_requested': z.object({ v: z.literal(1), interviewId: z.string() }),
  'interview.feedback_added': z.object({
    v: z.literal(1),
    interviewId: z.string(),
    feedbackId: z.string(),
  }),
  /** A message a person sent (template filled in); the worker delivers it. */
  'message.requested': z.object({ v: z.literal(1), messageId: z.string() }),
  /** A candidate or our team posted in an application's conversation. */
  'conversation.posted': z.object({ v: z.literal(1), messageId: z.string() }),
  /** Someone was given a task by someone else. */
  'task.assigned': z.object({ v: z.literal(1), taskId: z.string() }),
  /** A comment mentioned people (or was shared with the client). */
  'comment.posted': z.object({ v: z.literal(1), commentId: z.string() }),
  /** Someone asked for an AI job-description draft. */
  'jd.requested': z.object({ v: z.literal(1), draftId: z.string() }),
  /** A candidate erased their account; the worker closes what was still open. */
  'candidate.erased': z.object({ v: z.literal(1), candidateId: z.string() }),
  /** A recruiter sent a pre-screen chat link; the candidate gets it by email and WhatsApp. */
  'prescreen.sent': z.object({ v: z.literal(1), preScreenId: z.string() }),
  /** The candidate answered every question: summarise for the recruiter and tell them. */
  'prescreen.completed': z.object({ v: z.literal(1), preScreenId: z.string() }),
  'offer.made': z.object({ v: z.literal(1), offerId: z.string() }),
  'offer.updated': z.object({ v: z.literal(1), offerId: z.string(), status: z.string() }),
  /** Joined or did not join; joining starts the guarantee and, later, the invoice. */
  'joining.recorded': z.object({ v: z.literal(1), joiningId: z.string(), status: z.string() }),
  'joining.exited': z.object({
    v: z.literal(1),
    joiningId: z.string(),
    replacementDue: z.boolean(),
  }),
  'application.stage_changed': z.object({
    v: z.literal(1),
    applicationId: z.string(),
    from: z.object({ stage: z.string(), status: z.string() }),
    to: z.object({ stage: z.string(), status: z.string() }),
  }),
  /** Business development (FR-BD-03): leads, for CRM webhooks. */
  'lead.created': z.object({ v: z.literal(1), leadId: z.string() }),
  'lead.updated': z.object({ v: z.literal(1), leadId: z.string(), stageFrom: z.string() }),
  'lead.converted': z.object({ v: z.literal(1), leadId: z.string(), clientOrgId: z.string() }),
  /** Billing, for accounting webhooks. */
  'invoice.issued': z.object({ v: z.literal(1), invoiceId: z.string() }),
  'payment.recorded': z.object({ v: z.literal(1), invoiceId: z.string(), paymentId: z.string() }),
  /** A recruiter sent a voice interview link; the candidate is told. */
  'voice.sent': z.object({ v: z.literal(1), voiceInterviewId: z.string() }),
  /** A recorded answer arrived: scan it and transcribe it. */
  'voice.answer_uploaded': z.object({ v: z.literal(1), answerId: z.string() }),
  /** The candidate finished; assess once the transcripts are in. */
  'voice.completed': z.object({ v: z.literal(1), voiceInterviewId: z.string() }),
  /** Someone connected a calendar (FR-PLT-08); their upcoming interviews are written to it. */
  'calendar.connected': z.object({ v: z.literal(1), connectionId: z.string() }),
  /** A candidate asked for resume help (FR-CAN-12); the worker writes it. */
  'resume_help.requested': z.object({ v: z.literal(1), helpId: z.string() }),
  /** A file was uploaded that nothing else scans (e.g. joining documents); scan it now. */
  'file.uploaded': z.object({ v: z.literal(1), fileId: z.string() }),
  /** An admin asked to send a test delivery to one webhook endpoint. */
  'webhook.test_requested': z.object({ v: z.literal(1), endpointId: z.string() }),
} as const;

export type EventType = keyof typeof EventSchemas;
export type EventPayload<T extends EventType> = z.infer<(typeof EventSchemas)[T]>;

/** BullMQ queue names. Each has its own concurrency and retry policy in the worker. */
export const QUEUES = {
  notifications: 'notifications',
  searchIndex: 'search-index',
  resumeParse: 'resume-parse',
  importsExports: 'imports-exports',
  screening: 'screening',
  webhooks: 'webhooks',
  calendarSync: 'calendar-sync',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/**
 * Which queues each event goes to (one job per queue). Adding an event without a route is a
 * compile error.
 */
export const EVENT_ROUTES: Record<EventType, readonly QueueName[]> = {
  'auth.otp_requested': [QUEUES.notifications],
  'auth.password_reset_requested': [QUEUES.notifications],
  'iam.user_invited': [QUEUES.notifications],
  // Notifications for job events (account manager, assigned recruiters) arrive with the
  // communications module; until then the index is their only consumer.
  'job.submitted_for_approval': [QUEUES.searchIndex],
  // The index lists it; screening drafts its rubric.
  'job.published': [QUEUES.searchIndex, QUEUES.screening, QUEUES.webhooks],
  'job.status_changed': [QUEUES.searchIndex],
  'job.updated': [QUEUES.searchIndex],
  'candidate.created': [QUEUES.searchIndex],
  'candidate.updated': [QUEUES.searchIndex],
  'resume.uploaded': [QUEUES.resumeParse],
  // The parse already applied what it found; the index picks up the resume text.
  'resume.parsed': [QUEUES.searchIndex],
  'import.requested': [QUEUES.importsExports],
  'export.requested': [QUEUES.importsExports],
  'rubric.requested': [QUEUES.screening],
  'screening.requested': [QUEUES.screening],
  // Screening, notifications and reports subscribe as those modules arrive; until then the
  // notifications worker acknowledges them.
  // New applications are scored at once (docs/prd.md §6.2 step 2).
  'application.created': [QUEUES.notifications, QUEUES.screening, QUEUES.webhooks],
  'screening.completed': [QUEUES.notifications],
  'consent.requested': [QUEUES.notifications],
  'consent.responded': [QUEUES.notifications],
  'submission.created': [QUEUES.notifications, QUEUES.webhooks],
  'submission.decided': [QUEUES.notifications, QUEUES.webhooks],
  'application.stage_changed': [QUEUES.notifications, QUEUES.webhooks],
  'interview.scheduled': [QUEUES.notifications, QUEUES.calendarSync],
  'interview.cancelled': [QUEUES.notifications, QUEUES.calendarSync],
  'interview.reschedule_requested': [QUEUES.notifications],
  'interview.feedback_added': [QUEUES.notifications],
  'message.requested': [QUEUES.notifications],
  'conversation.posted': [QUEUES.notifications],
  'task.assigned': [QUEUES.notifications],
  'jd.requested': [QUEUES.screening],
  'candidate.erased': [QUEUES.importsExports],
  'prescreen.sent': [QUEUES.notifications],
  'prescreen.completed': [QUEUES.screening, QUEUES.notifications],
  'comment.posted': [QUEUES.notifications],
  'offer.made': [QUEUES.notifications, QUEUES.webhooks],
  'offer.updated': [QUEUES.notifications],
  'joining.recorded': [QUEUES.notifications, QUEUES.webhooks],
  'joining.exited': [QUEUES.notifications],
  'lead.created': [QUEUES.webhooks],
  'lead.updated': [QUEUES.webhooks],
  'lead.converted': [QUEUES.webhooks],
  'invoice.issued': [QUEUES.webhooks],
  'payment.recorded': [QUEUES.webhooks],
  'webhook.test_requested': [QUEUES.webhooks],
  'file.uploaded': [QUEUES.importsExports],
  'resume_help.requested': [QUEUES.screening],
  'calendar.connected': [QUEUES.calendarSync],
  'voice.sent': [QUEUES.notifications],
  'voice.answer_uploaded': [QUEUES.screening],
  'voice.completed': [QUEUES.screening, QUEUES.notifications],
};

/** The BullMQ job data for an outbox event. */
export interface OutboxJobData<T extends EventType = EventType> {
  outboxId: string;
  eventType: T;
  aggregateType: string;
  aggregateId: string;
  payload: EventPayload<T>;
  requestId?: string;
}
