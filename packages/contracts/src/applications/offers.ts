import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── Offers, joining and the replacement guarantee (FR-CLI-10, FR-REC-17) ──

/** made: extended to the candidate. accepted / declined: their answer. revoked: withdrawn by the client. */
export const OFFER_STATUSES = ['made', 'accepted', 'declined', 'revoked'] as const;
export type OfferStatus = (typeof OFFER_STATUSES)[number];
export const OFFER_STATUS_LABEL: Record<OfferStatus, string> = {
  made: 'Offer made',
  accepted: 'Accepted',
  declined: 'Declined',
  revoked: 'Revoked',
};

/** joined: started work. no_show: accepted but never joined. exited: left after joining. */
export const JOINING_STATUSES = ['joined', 'no_show', 'exited'] as const;
export type JoiningStatus = (typeof JOINING_STATUSES)[number];
export const JOINING_STATUS_LABEL: Record<JoiningStatus, string> = {
  joined: 'Joined',
  no_show: 'Did not join',
  exited: 'Left',
};

/** Post-joining check-ins, in days after the joining date (FR-REC-17). */
export const FOLLOW_UP_DAYS = [1, 30, 60, 90] as const;
export const FOLLOW_UP_OUTCOMES = ['settled', 'at_risk', 'unreachable'] as const;
export type FollowUpOutcome = (typeof FOLLOW_UP_OUTCOMES)[number];
export const FOLLOW_UP_OUTCOME_LABEL: Record<FollowUpOutcome, string> = {
  settled: 'Settled in',
  at_risk: 'At risk',
  unreachable: 'Could not reach',
};

/**
 * Days after joining in which we replace a hire who leaves, until client contracts carry their
 * own term (FR-ADM-02). Each joining keeps the value it was recorded with.
 */
export const DEFAULT_REPLACEMENT_DAYS = 90;

export const OFFER_LIMITS = { notesChars: 1_000, reasonChars: 500, maxCtcLakhs: 10_000 } as const;

const isoDate = z.iso.date();
const optionalNote = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null);
const reasonId = z.string().regex(/^[1-9]\d{0,18}$/, 'Choose a reason');
const lakhs = z.number().positive('Enter the offered CTC').max(OFFER_LIMITS.maxCtcLakhs);

/** Record an offer the client has made. */
export const MakeOfferRequestSchema = z
  .object({
    offeredCtcLakhs: lakhs,
    offerDate: isoDate,
    expectedJoiningDate: isoDate.nullable().default(null),
    notes: optionalNote(OFFER_LIMITS.notesChars),
  })
  .refine((o) => !o.expectedJoiningDate || o.expectedJoiningDate >= o.offerDate, {
    path: ['expectedJoiningDate'],
    message: 'Joining comes after the offer',
  });
export type MakeOfferRequest = z.output<typeof MakeOfferRequestSchema>;
export type MakeOfferInput = z.input<typeof MakeOfferRequestSchema>;

export const OFFER_ACTIONS = ['accept', 'decline', 'revoke', 'update'] as const;
export type OfferAction = (typeof OFFER_ACTIONS)[number];

/** Which actions each offer status allows. */
export const OFFER_ACTIONS_FROM: Record<OfferStatus, readonly OfferAction[]> = {
  made: ['accept', 'decline', 'revoke', 'update'],
  accepted: ['revoke', 'update'],
  declined: [],
  revoked: [],
};

/**
 * The candidate's answer, the client withdrawing it, or new terms. Declining closes the
 * application as the candidate's drop; revoking as the client's rejection; both need a reason.
 */
export const UpdateOfferRequestSchema = z
  .object({
    action: z.enum(OFFER_ACTIONS),
    reasonId: reasonId.optional(),
    note: optionalNote(OFFER_LIMITS.reasonChars),
    offeredCtcLakhs: lakhs.optional(),
    expectedJoiningDate: isoDate.nullable().optional(),
    version: z.number().int().positive(),
  })
  .superRefine((v, ctx) => {
    if ((v.action === 'decline' || v.action === 'revoke') && !v.reasonId) {
      ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
    }
    if (
      v.action === 'update' &&
      v.offeredCtcLakhs === undefined &&
      v.expectedJoiningDate === undefined
    ) {
      ctx.addIssue({ code: 'custom', path: ['offeredCtcLakhs'], message: 'Change something' });
    }
  });
export type UpdateOfferRequest = z.output<typeof UpdateOfferRequestSchema>;
export type UpdateOfferInput = z.input<typeof UpdateOfferRequestSchema>;

/** After an accepted offer: the candidate joined on a date, or did not join (with a reason). */
export const RecordJoiningRequestSchema = z
  .object({
    outcome: z.enum(['joined', 'no_show']),
    joinedOn: isoDate.optional(),
    reasonId: reasonId.optional(),
    note: optionalNote(OFFER_LIMITS.reasonChars),
  })
  .superRefine((v, ctx) => {
    if (v.outcome === 'joined' && !v.joinedOn) {
      ctx.addIssue({ code: 'custom', path: ['joinedOn'], message: 'Enter the joining date' });
    }
    if (v.outcome === 'no_show' && !v.reasonId) {
      ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
    }
  });
export type RecordJoiningRequest = z.output<typeof RecordJoiningRequestSchema>;
export type RecordJoiningInput = z.input<typeof RecordJoiningRequestSchema>;

/** The hire left. Inside the guarantee window a replacement is owed. */
export const RecordExitRequestSchema = z.object({
  exitDate: isoDate,
  reason: z.string().trim().min(3, 'Say why they left').max(OFFER_LIMITS.reasonChars),
  version: z.number().int().positive(),
});
export type RecordExitRequest = z.output<typeof RecordExitRequestSchema>;

export const RecordFollowUpRequestSchema = z.object({
  outcome: z.enum(FOLLOW_UP_OUTCOMES),
  note: optionalNote(OFFER_LIMITS.notesChars),
});
export type RecordFollowUpRequest = z.output<typeof RecordFollowUpRequestSchema>;
export type RecordFollowUpInput = z.input<typeof RecordFollowUpRequestSchema>;

export const FollowUpQuerySchema = z.object({
  due: z.enum(['overdue', 'week', 'all']).catch('week').default('week'),
});
export type FollowUpQuery = z.output<typeof FollowUpQuerySchema>;

/** FR-CAN-15: the candidate accepts or declines the offer themselves. */
export const CandidateOfferResponseSchema = z
  .object({
    decision: z.enum(['accept', 'decline']),
    /** A candidate_drop reason, required to decline. */
    reasonId: reasonId.optional(),
    note: optionalNote(OFFER_LIMITS.reasonChars),
    version: z.number().int().positive(),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'decline' && !v.reasonId) {
      ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
    }
  });
export type CandidateOfferResponse = z.output<typeof CandidateOfferResponseSchema>;
export type CandidateOfferResponseInput = z.input<typeof CandidateOfferResponseSchema>;

/** FR-CAN-15: what a candidate uploads for joining. */
export const JOINING_DOC_TYPES = [
  'signed_offer',
  'id_proof',
  'address_proof',
  'education',
  'experience',
  'payslip',
  'bank',
  'photo',
  'other',
] as const;
export type JoiningDocType = (typeof JOINING_DOC_TYPES)[number];
export const JOINING_DOC_TYPE_LABEL: Record<JoiningDocType, string> = {
  signed_offer: 'Signed offer letter',
  id_proof: 'ID proof (PAN, Aadhaar, passport)',
  address_proof: 'Address proof',
  education: 'Education certificate',
  experience: 'Experience or relieving letter',
  payslip: 'Recent payslip',
  bank: 'Bank details (cancelled cheque)',
  photo: 'Photograph',
  other: 'Other',
};

export const JOINING_DOC_LIMITS = { perOffer: 20, bytes: 5 * 1024 * 1024 } as const;

export const JoiningDocTypeSchema = z.object({ docType: z.enum(JOINING_DOC_TYPES) });

export interface JoiningDocumentItem {
  id: string;
  docType: JoiningDocType;
  fileName: string;
  size: number;
  uploadedAt: string;
  /** False while the virus scan runs, or if it failed. */
  ready: boolean;
}

/** Uploads are open once the offer is accepted, until the candidate did not join. */
export function canUploadJoiningDocs(offerStatus: OfferStatus, joiningStatus: string | null) {
  return offerStatus === 'accepted' && joiningStatus !== 'no_show';
}

// ── Responses ──

export interface OfferItem {
  id: string;
  status: OfferStatus;
  offeredCtcPaise: number;
  offerDate: string;
  expectedJoiningDate: string | null;
  notes: string | null;
  /** Why it was declined or revoked. */
  reason: { id: string; name: string } | null;
  createdBy: PersonRef | null;
  updatedAt: string;
  version: number;
  can: { actions: OfferAction[]; recordJoining: boolean };
}

export interface FollowUpItem {
  id: string;
  day: number;
  dueOn: string;
  outcome: FollowUpOutcome | null;
  note: string | null;
  doneBy: PersonRef | null;
  doneAt: string | null;
  overdue: boolean;
  can: { record: boolean };
}

export interface JoiningItem {
  id: string;
  status: JoiningStatus;
  joinedOn: string | null;
  replacementDays: number;
  /** The last day a leaver is replaced free. */
  guaranteeEndsOn: string | null;
  exitDate: string | null;
  exitReason: string | null;
  /** Set on exit: whether it fell inside the guarantee (a replacement is owed). */
  replacementDue: boolean | null;
  /** Why they did not join. */
  reason: { id: string; name: string } | null;
  followUps: FollowUpItem[];
  version: number;
  can: { exit: boolean };
}

/** FR-CAN-07: what the candidate sees of their offer. */
export interface CandidateOffer {
  id: string;
  version: number;
  offerDate: string;
  /** The candidate may accept or decline (FR-CAN-15). */
  canRespond: boolean;
  /** The candidate may upload joining documents. */
  canUpload: boolean;
  status: OfferStatus;
  offeredCtcPaise: number;
  expectedJoiningDate: string | null;
  joinedOn: string | null;
}

/** FR-REC-17: one check-in due, for the follow-ups list. */
export interface FollowUpQueueItem {
  id: string;
  day: number;
  dueOn: string;
  overdue: boolean;
  applicationId: string;
  job: { id: string; title: string; clientName: string };
  candidate: { id: string; fullName: string | null };
  joinedOn: string;
  guaranteeEndsOn: string;
}

// ── Dates ──

/** An ISO date ("2026-12-20") plus `days`, as an ISO date. */
export function addDays(isoDay: string, days: number): string {
  const d = new Date(`${isoDay}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Today in IST as an ISO date. */
export function istToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
