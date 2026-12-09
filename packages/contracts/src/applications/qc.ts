import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── L1 screening calls (FR-REC-11) ──

export const CALL_OUTCOMES = ['interested', 'not_interested', 'no_answer', 'call_back'] as const;
export type CallOutcome = (typeof CALL_OUTCOMES)[number];
export const CALL_OUTCOME_LABEL: Record<CallOutcome, string> = {
  interested: 'Interested',
  not_interested: 'Not interested',
  no_answer: 'No answer',
  call_back: 'Call back later',
};

const lakhs = z.number().min(0).max(10_000).nullable().default(null);

/** One call with the candidate; an "interested" call can complete the L1 screening. */
export const LogCallRequestSchema = z
  .object({
    outcome: z.enum(CALL_OUTCOMES),
    currentCtcLakhs: lakhs,
    expectedCtcLakhs: lakhs,
    noticeDays: z.number().int().min(0).max(365).nullable().default(null),
    reasonForChange: z.string().trim().max(500).nullable().default(null),
    /** 1 (poor) to 5 (excellent). */
    communicationRating: z.number().int().min(1).max(5).nullable().default(null),
    notes: z.string().trim().max(2_000).nullable().default(null),
    /** Move the application to "L1 call done". */
    completeL1: z.boolean().default(false),
  })
  .superRefine((c, ctx) => {
    if (!c.completeL1) return;
    if (c.outcome !== 'interested') {
      ctx.addIssue({
        code: 'custom',
        path: ['completeL1'],
        message: 'Only an interested candidate completes L1',
      });
    }
    const required = [
      ['currentCtcLakhs', 'Confirm the current CTC'],
      ['expectedCtcLakhs', 'Confirm the expected CTC'],
      ['noticeDays', 'Confirm the notice period'],
      ['communicationRating', 'Rate the communication'],
    ] as const;
    for (const [key, message] of required) {
      if (c[key] === null) ctx.addIssue({ code: 'custom', path: [key], message });
    }
  });
export type LogCallRequest = z.output<typeof LogCallRequestSchema>;
export type LogCallInput = z.input<typeof LogCallRequestSchema>;

export interface ScreeningCallItem {
  id: string;
  outcome: CallOutcome;
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  reasonForChange: string | null;
  communicationRating: number | null;
  notes: string | null;
  recruiter: PersonRef | null;
  calledAt: string;
}

// ── QC (FR-REC-12) ──

export const QC_STATUSES = ['pending', 'passed', 'sent_back'] as const;
export type QcStatus = (typeof QC_STATUSES)[number];

/** What the screener confirms before a profile can reach the client. */
export const QC_CHECKS = ['fit', 'communication', 'ctc', 'notice', 'resume'] as const;
export type QcCheck = (typeof QC_CHECKS)[number];
export const QC_CHECK_LABEL: Record<QcCheck, string> = {
  fit: 'Skills and experience fit the job',
  communication: 'Communication is good enough for the role',
  ctc: 'Current and expected CTC are confirmed and within budget',
  notice: 'Notice period is confirmed',
  resume: 'Resume is current and complete',
};

export const RequestQcRequestSchema = z.object({
  note: z.string().trim().max(1_000).nullable().default(null),
});
export type RequestQcRequest = z.output<typeof RequestQcRequestSchema>;

export const QcDecisionRequestSchema = z
  .object({
    decision: z.enum(['pass', 'send_back']),
    checklist: z.partialRecord(z.enum(QC_CHECKS), z.boolean()),
    comment: z.string().trim().max(1_000).nullable().default(null),
    /** A qc_send_back reason, required when sending back. */
    reasonId: z
      .string()
      .regex(/^[1-9]\d{0,18}$/)
      .optional(),
  })
  .superRefine((d, ctx) => {
    if (d.decision === 'pass') {
      const missing = QC_CHECKS.filter((k) => d.checklist[k] !== true);
      if (missing.length > 0) {
        ctx.addIssue({ code: 'custom', path: ['checklist'], message: 'Tick every check to pass' });
      }
    } else {
      if (!d.reasonId)
        ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
      if (!d.comment || d.comment.length < 10) {
        ctx.addIssue({ code: 'custom', path: ['comment'], message: 'Say what needs fixing' });
      }
    }
  });
export type QcDecisionRequest = z.output<typeof QcDecisionRequestSchema>;
export type QcDecisionInput = z.input<typeof QcDecisionRequestSchema>;

export interface QcReviewItem {
  id: string;
  status: QcStatus;
  note: string | null;
  requestedBy: PersonRef | null;
  requestedAt: string;
  checklist: Partial<Record<QcCheck, boolean>>;
  comment: string | null;
  reason: { id: string; name: string } | null;
  screener: PersonRef | null;
  decidedAt: string | null;
}

/** One application waiting for QC, for the screener's queue. */
export interface QcQueueItem {
  reviewId: string;
  applicationId: string;
  job: { id: string; title: string; clientName: string };
  candidate: { id: string; fullName: string | null; currentTitle: string | null };
  score: number | null;
  requestedBy: PersonRef | null;
  requestedAt: string;
  note: string | null;
}
