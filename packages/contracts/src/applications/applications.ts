import { z } from 'zod';
import type { EmploymentType, WorkMode } from '../jobs/jobs';
import type { PersonRef } from '../organizations/organizations';
import type { ScoreBucket } from '../screening/scores';
import type { QcReviewItem, ScreeningCallItem } from './qc';
import type { CandidateInterview, InterviewItem } from './interviews';
import type { CandidateOffer, JoiningItem, OfferItem } from './offers';
import type { ConsentItem, SubmissionItem, SubmitReadiness } from './submissions';

// ── Pipeline (docs/prd.md §4.2, docs/lld-api.md §11.2) ──

/**
 * The pipeline, in order. Categories are fixed so reports work across clients; per-client
 * stage names (pipeline templates) can rename stages later without changing these keys.
 */
export const APPLICATION_STAGES = [
  'new',
  'ai_screened',
  'shortlisted',
  'l1_done',
  'consent_pending',
  'qc_passed',
  'submitted',
  'client_shortlisted',
  'interview',
  'offered',
  'joined',
] as const;
export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export const STAGE_CATEGORIES = [
  'sourcing',
  'screening',
  'client',
  'interview',
  'offer',
  'hired',
] as const;
export type StageCategory = (typeof STAGE_CATEGORIES)[number];

/**
 * manual: recruiters move applications here by hand. workflow: only the owning process sets
 * it (AI screening, consent and QC, submission, the client's decision, interviews, offers).
 */
export type StageEntry = 'manual' | 'workflow';

export interface StageDefinition {
  key: ApplicationStage;
  name: string;
  category: StageCategory;
  entry: StageEntry;
  /** What the candidate sees while the application is active at this stage. */
  candidateLabel: string;
}

export const STAGE_DEFINITIONS: Record<ApplicationStage, StageDefinition> = {
  new: {
    key: 'new',
    name: 'New',
    category: 'sourcing',
    entry: 'manual',
    candidateLabel: 'Applied',
  },
  ai_screened: {
    key: 'ai_screened',
    name: 'AI screened',
    category: 'screening',
    entry: 'workflow',
    candidateLabel: 'Under review',
  },
  shortlisted: {
    key: 'shortlisted',
    name: 'Shortlisted',
    category: 'screening',
    entry: 'manual',
    candidateLabel: 'Under review',
  },
  l1_done: {
    key: 'l1_done',
    name: 'L1 call done',
    category: 'screening',
    entry: 'manual',
    candidateLabel: 'Under review',
  },
  consent_pending: {
    key: 'consent_pending',
    name: 'Consent pending',
    category: 'screening',
    entry: 'workflow',
    candidateLabel: 'Action needed: approve sharing',
  },
  qc_passed: {
    key: 'qc_passed',
    name: 'QC passed',
    category: 'screening',
    entry: 'workflow',
    candidateLabel: 'Under review',
  },
  submitted: {
    key: 'submitted',
    name: 'Submitted',
    category: 'client',
    entry: 'workflow',
    candidateLabel: 'Shared with employer',
  },
  client_shortlisted: {
    key: 'client_shortlisted',
    name: 'Client shortlisted',
    category: 'client',
    entry: 'workflow',
    candidateLabel: 'Shortlisted',
  },
  interview: {
    key: 'interview',
    name: 'Interview',
    category: 'interview',
    entry: 'workflow',
    candidateLabel: 'Interview',
  },
  offered: {
    key: 'offered',
    name: 'Offered',
    category: 'offer',
    entry: 'workflow',
    candidateLabel: 'Offer received',
  },
  joined: {
    key: 'joined',
    name: 'Joined',
    category: 'hired',
    entry: 'workflow',
    candidateLabel: 'Joined',
  },
};

export const MANUAL_STAGES: readonly ApplicationStage[] = APPLICATION_STAGES.filter(
  (s) => STAGE_DEFINITIONS[s].entry === 'manual',
);

/**
 * active: moving through the stages. on_hold: paused at its stage. rejected / withdrawn: closed,
 * with a reason; the stage is kept so a reopen returns there. hired: joined.
 */
export const APPLICATION_STATUSES = [
  'active',
  'on_hold',
  'rejected',
  'withdrawn',
  'hired',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  hired: 'Hired',
};

export const APPLICATION_SOURCES = ['applied', 'sourced', 'referred', 'imported'] as const;
export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];
export const APPLICATION_SOURCE_LABEL: Record<ApplicationSource, string> = {
  applied: 'Applied',
  sourced: 'Sourced',
  referred: 'Referred',
  imported: 'Imported',
};

/** What a recruiter can do to an application; the stage machine decides if it is allowed now. */
export const APPLICATION_ACTIONS = [
  'move',
  'hold',
  'resume',
  'reject',
  'withdraw',
  'reopen',
] as const;
export type ApplicationAction = (typeof APPLICATION_ACTIONS)[number];

/** Reason-code category each closing action draws from. */
export const ACTION_REASON_CATEGORY = {
  reject: 'client_rejection',
  withdraw: 'candidate_drop',
} as const;

/** Candidates hear "Not selected" this long after a rejection, never the moment it happens. */
export const REJECTION_NOTICE_DELAY_HOURS = 48;

export const APPLICATION_LIMITS = {
  answerChars: 2_000,
  noteChars: 1_000,
  /** Candidates tagged or applications moved in one request. */
  bulk: 100,
} as const;

// ── Requests ──

export const ScreeningAnswerInputSchema = z.object({
  questionId: z.string().regex(/^[1-9]\d{0,18}$/, 'Invalid question'),
  answer: z.string().trim().max(APPLICATION_LIMITS.answerChars),
});
export type ScreeningAnswerInput = z.output<typeof ScreeningAnswerInputSchema>;

/** FR-CAN-06: apply with the saved profile, answering the job's questions. */
export const ApplyRequestSchema = z.object({
  answers: z
    .array(ScreeningAnswerInputSchema)
    .max(20)
    .refine(
      (a) => new Set(a.map((x) => x.questionId)).size === a.length,
      'Answer each question once',
    )
    .default([]),
});
export type ApplyRequest = z.output<typeof ApplyRequestSchema>;
export type ApplyInput = z.input<typeof ApplyRequestSchema>;

/** FR-REC-08: tag candidates to a job. */
export const TagCandidatesRequestSchema = z.object({
  candidateIds: z
    .array(z.string().length(26))
    .min(1)
    .max(APPLICATION_LIMITS.bulk)
    .refine((ids) => new Set(ids).size === ids.length, 'Each candidate once'),
});
export type TagCandidatesRequest = z.output<typeof TagCandidatesRequestSchema>;

const actionFields = {
  action: z.enum(APPLICATION_ACTIONS),
  /** The target stage, for "move". */
  stage: z.enum(APPLICATION_STAGES).optional(),
  /** Required for reject and withdraw. */
  reasonId: z
    .string()
    .regex(/^[1-9]\d{0,18}$/)
    .optional(),
  note: z.string().trim().max(APPLICATION_LIMITS.noteChars).optional(),
};

function actionRefine(
  v: {
    action: ApplicationAction;
    stage?: ApplicationStage | undefined;
    reasonId?: string | undefined;
  },
  ctx: z.RefinementCtx,
) {
  if (v.action === 'move' && !v.stage) {
    ctx.addIssue({ code: 'custom', path: ['stage'], message: 'Choose the stage to move to' });
  }
  if ((v.action === 'reject' || v.action === 'withdraw') && !v.reasonId) {
    ctx.addIssue({ code: 'custom', path: ['reasonId'], message: 'Choose a reason' });
  }
}

/** FR-REC-09: one stage change, guarded by the version read. */
export const MoveApplicationRequestSchema = z
  .object({ ...actionFields, version: z.number().int().positive() })
  .superRefine(actionRefine);
export type MoveApplicationRequest = z.output<typeof MoveApplicationRequestSchema>;
export type MoveApplicationInput = z.input<typeof MoveApplicationRequestSchema>;

/** FR-REC-09: the same change for many applications of one job; each succeeds or fails alone. */
export const BulkMoveRequestSchema = z
  .object({
    ...actionFields,
    applicationIds: z
      .array(z.string().length(26))
      .min(1)
      .max(APPLICATION_LIMITS.bulk)
      .refine((ids) => new Set(ids).size === ids.length, 'Each application once'),
  })
  .superRefine(actionRefine);
export type BulkMoveRequest = z.output<typeof BulkMoveRequestSchema>;
export type BulkMoveInput = z.input<typeof BulkMoveRequestSchema>;

export const WithdrawApplicationRequestSchema = z.object({
  reasonId: z.string().regex(/^[1-9]\d{0,18}$/, 'Choose a reason'),
});
export type WithdrawApplicationRequest = z.output<typeof WithdrawApplicationRequestSchema>;

export const ListApplicationsQuerySchema = z.object({
  status: z.enum(APPLICATION_STATUSES).default('active'),
  stage: z.enum(APPLICATION_STAGES).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});
export type ListApplicationsQuery = z.output<typeof ListApplicationsQuerySchema>;

// ── Responses ──

/** The candidate on a pipeline card: enough to triage without opening the profile. */
export interface ApplicationCandidate {
  id: string;
  fullName: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  location: string | null;
  skills: string[];
}

export interface ApplicationCard {
  id: string;
  jobId: string;
  candidate: ApplicationCandidate;
  source: ApplicationSource;
  stage: ApplicationStage;
  status: ApplicationStatus;
  knockoutFailed: boolean;
  /** The AI screening score (or its override), 0–100; null until scored. */
  score: number | null;
  bucket: ScoreBucket | null;
  appliedAt: string;
  lastStageChangeAt: string;
  version: number;
}

export interface ApplicationHistoryItem {
  id: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  reason: { id: string; name: string } | null;
  note: string | null;
  actor: PersonRef | null;
  actorType: 'internal' | 'client' | 'candidate' | 'system';
  at: string;
}

export interface ScreeningAnswerItem {
  questionId: string;
  prompt: string;
  answer: string;
  /** False when a knockout question got an answer it does not accept. */
  passed: boolean | null;
}

/** What the actor may do now; a UI hint, the API checks again. */
export interface ApplicationPermissions {
  actions: ApplicationAction[];
  /** Stages a "move" may target. */
  stages: ApplicationStage[];
}

export interface ApplicationDetail extends ApplicationCard {
  job: { id: string; title: string; clientName: string };
  answers: ScreeningAnswerItem[];
  history: ApplicationHistoryItem[];
  /** L1 screening calls, newest first (FR-REC-11). */
  calls: ScreeningCallItem[];
  /** The latest QC review, if any (FR-REC-12). */
  qc: QcReviewItem | null;
  /** The latest consent request for this job (FR-CAN-08). */
  consent: ConsentItem | null;
  /** Set once submitted to the client (FR-REC-13). */
  submission: SubmissionItem | null;
  /** For people who may submit: whether it can go to the client now, and if not, why. */
  submit: SubmitReadiness | null;
  /** Interview rounds, in order (FR-REC-16). */
  interviews: InterviewItem[];
  /** The offer, once the client makes one (FR-REC-17). */
  offer: OfferItem | null;
  /** Joining (or not), the guarantee and the post-joining follow-ups. */
  joining: JoiningItem | null;
  can: ApplicationPermissions & {
    logCall: boolean;
    requestQc: boolean;
    decideQc: boolean;
    requestConsent: boolean;
    submit: boolean;
    scheduleInterview: boolean;
    makeOffer: boolean;
  };
}

export interface PipelineSummary {
  job: { id: string; title: string; status: string; clientName: string };
  /** Active applications per stage. */
  stages: {
    key: ApplicationStage;
    name: string;
    category: StageCategory;
    entry: StageEntry;
    count: number;
  }[];
  statuses: Record<ApplicationStatus, number>;
  can: { tag: boolean; move: boolean; skip: boolean };
}

export interface TagCandidatesResult {
  created: { candidateId: string; applicationId: string }[];
  skipped: { candidateId: string; reason: 'already_tagged' | 'not_found' }[];
}

export interface BulkMoveResult {
  moved: string[];
  failed: { applicationId: string; code: string; message: string }[];
}

/** One step the candidate sees on their tracker. */
export interface CandidateTimelineStep {
  label: string;
  at: string;
}

/** FR-CAN-07: the candidate's view of an application. */
export interface MyApplication {
  id: string;
  job: {
    id: string;
    slug: string;
    title: string;
    company: string | null;
    locations: string[];
    workMode: WorkMode;
    employmentType: EmploymentType;
    /** False once the job is closed or off the board. */
    open: boolean;
  };
  label: string;
  /** active: in progress. closed: not selected, withdrawn or joined. */
  state: 'active' | 'action_needed' | 'closed';
  appliedAt: string;
  updatedAt: string;
  timeline: CandidateTimelineStep[];
  canWithdraw: boolean;
  /** A request to share the profile with the employer, waiting for an answer or answered. */
  consent: ConsentItem | null;
  /** Interview rounds that are proposed, scheduled or done (FR-CAN-13). */
  interviews: CandidateInterview[];
  /** The offer made to them, if any. */
  offer: CandidateOffer | null;
}
