import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';
import type { InterviewItem } from './interviews';
import type { JoiningItem, OfferItem } from './offers';

// ── Consent to share with a client (FR-CAN-08, DPDP) ──

export const CONSENT_STATUSES = ['pending', 'accepted', 'declined'] as const;
export type ConsentStatus = (typeof CONSENT_STATUSES)[number];

/** Bump when the wording the candidate agrees to changes; each consent records the version. */
export const CONSENT_NOTICE_VERSION = 'share-with-client@1';

export function consentNotice(company: string, jobTitle: string): string {
  return `We would like to share your profile and resume with ${company} for the ${jobTitle} role. They will see your work history, skills, education, current and expected pay and notice period. Your phone number and email stay hidden until they shortlist you.`;
}

export const ConsentResponseSchema = z.object({ decision: z.enum(['accept', 'decline']) });
export type ConsentResponse = z.output<typeof ConsentResponseSchema>;

export interface ConsentItem {
  id: string;
  status: ConsentStatus;
  /** The client's real name: consent has to say who will see the profile. */
  company: string;
  notice: string;
  requestedAt: string;
  respondedAt: string | null;
}

// ── Submission to the client (FR-REC-13) ──

/** How long a submission makes the recruiter the candidate's owner for that client. */
export const OWNERSHIP_DAYS = 90;

export const SUBMISSION_LIMITS = { summaryChars: 1_200, keyPoints: 6, keyPointChars: 200 } as const;

export const SubmitApplicationRequestSchema = z.object({
  summary: z
    .string()
    .trim()
    .min(30, 'Write a few sentences on why this candidate fits')
    .max(SUBMISSION_LIMITS.summaryChars),
  keyPoints: z
    .array(z.string().trim().min(3).max(SUBMISSION_LIMITS.keyPointChars))
    .min(1, 'Add at least one key fit point')
    .max(SUBMISSION_LIMITS.keyPoints),
});
export type SubmitApplicationRequest = z.output<typeof SubmitApplicationRequestSchema>;

export const CLIENT_SUBMISSION_STATUSES = [
  'pending',
  'shortlisted',
  'rejected',
  'on_hold',
  'info_requested',
] as const;
export type ClientSubmissionStatus = (typeof CLIENT_SUBMISSION_STATUSES)[number];
export const CLIENT_SUBMISSION_STATUS_LABEL: Record<ClientSubmissionStatus, string> = {
  pending: 'Pending review',
  shortlisted: 'Shortlisted',
  rejected: 'Rejected',
  on_hold: 'On hold',
  info_requested: 'Info requested',
};

export interface SubmissionItem {
  id: string;
  summary: string;
  keyPoints: string[];
  clientStatus: ClientSubmissionStatus;
  clientFeedback: string | null;
  submittedBy: PersonRef | null;
  submittedAt: string;
  decidedAt: string | null;
}

/** Why a submission is not possible yet; shown before the recruiter writes the card. */
export interface SubmitReadiness {
  ready: boolean;
  blockers: string[];
}

// ── The client's review (FR-CLI-06, FR-CLI-07, docs/lld-api.md §11.3) ──

export const CLIENT_DECISIONS = ['shortlist', 'reject', 'hold', 'request_info'] as const;
export type ClientDecision = (typeof CLIENT_DECISIONS)[number];

/** Which decisions each client status allows (docs/lld-api.md §11.3). */
export const CLIENT_DECISION_FROM: Record<ClientSubmissionStatus, readonly ClientDecision[]> = {
  pending: ['shortlist', 'reject', 'hold', 'request_info'],
  info_requested: ['shortlist', 'reject', 'hold'],
  on_hold: ['shortlist', 'reject'],
  shortlisted: ['reject'],
  rejected: [],
};

export const CLIENT_DECISION_RESULT: Record<ClientDecision, ClientSubmissionStatus> = {
  shortlist: 'shortlisted',
  reject: 'rejected',
  hold: 'on_hold',
  request_info: 'info_requested',
};

/** Decisions a client can apply to several profiles at once (FR-CLI-08); asking for info needs a note each. */
export const BULK_CLIENT_DECISIONS = ['shortlist', 'hold', 'reject'] as const;
export type BulkClientDecision = (typeof BULK_CLIENT_DECISIONS)[number];

/** The picked submissions a bulk decision applies to; the rest are left as they are. */
export function bulkDecisionTargets<T extends { status: ClientSubmissionStatus }>(
  items: readonly T[],
  decision: BulkClientDecision,
): T[] {
  return items.filter((s) => CLIENT_DECISION_FROM[s.status].includes(decision));
}

/** Most profiles shown side by side; more stop being readable on a laptop. */
export const COMPARE_MAX = 4;

/** Skills every compared profile has, matched case-insensitively, in the first profile's order. */
export function sharedSkills(lists: readonly (readonly string[])[]): string[] {
  const [first, ...rest] = lists;
  if (!first || rest.length === 0) return [];
  const sets = rest.map((l) => new Set(l.map((k) => k.toLowerCase())));
  return first.filter((k) => sets.every((set) => set.has(k.toLowerCase())));
}

export const ClientDecisionRequestSchema = z
  .object({
    decision: z.enum(CLIENT_DECISIONS),
    /** A client_rejection reason, required to reject. */
    reasonId: z
      .string()
      .regex(/^[1-9]\d{0,18}$/)
      .optional(),
    feedback: z.string().trim().max(2_000).nullable().default(null),
    version: z.number().int().positive(),
  })
  .superRefine((d, ctx) => {
    if (d.decision === 'reject' && !d.reasonId) {
      ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
    }
    if (d.decision === 'request_info' && (!d.feedback || d.feedback.length < 5)) {
      ctx.addIssue({
        code: 'custom',
        path: ['feedback'],
        message: 'Say what you would like to know',
      });
    }
  });
export type ClientDecisionRequest = z.output<typeof ClientDecisionRequestSchema>;
export type ClientDecisionInput = z.input<typeof ClientDecisionRequestSchema>;

/** A submitted candidate as the client sees them: no contact details until shortlisted. */
export interface ClientSubmissionItem {
  id: string;
  jobId: string;
  /** For the shared comment thread on this candidate (FR-CLI-11). */
  applicationId: string;
  candidate: {
    fullName: string | null;
    headline: string | null;
    currentTitle: string | null;
    currentCompany: string | null;
    totalExpMonths: number | null;
    location: string | null;
    skills: string[];
  };
  /** As confirmed on our L1 call, else as the candidate stated. */
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  summary: string;
  keyPoints: string[];
  /** Our AI fit summary and bucket; clients never see criterion scores (docs/prd.md §6.3). */
  aiFit: { bucket: 'strong' | 'possible' | 'weak'; summary: string | null } | null;
  status: ClientSubmissionStatus;
  feedback: string | null;
  submittedAt: string;
  decidedAt: string | null;
  version: number;
}

export interface ClientSubmissionDetail extends ClientSubmissionItem {
  experiences: {
    title: string;
    company: string;
    startMonth: string | null;
    endMonth: string | null;
    isCurrent: boolean;
  }[];
  educations: { degree: string; institution: string | null; endYear: number | null }[];
  /** Revealed only once shortlisted; every reveal is logged. */
  contact: { email: string | null; phone: string | null } | null;
  /** Interview rounds, in order (FR-CLI-09). */
  interviews: InterviewItem[];
  /** The offer and joining (FR-CLI-10). */
  offer: OfferItem | null;
  joining: JoiningItem | null;
  can: { decide: ClientDecision[]; scheduleInterview: boolean; makeOffer: boolean };
}
