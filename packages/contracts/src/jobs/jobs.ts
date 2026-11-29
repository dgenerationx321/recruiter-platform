import { z } from 'zod';
import { MasterIdSchema } from '../masters/masters';
import type { PersonRef } from '../organizations/organizations';

// ── Vocabulary ──

/** Job lifecycle (docs/lld-api.md §11.1). Filled and Cancelled are terminal. */
export const JOB_STATUSES = [
  'draft',
  'pending_approval',
  'changes_requested',
  'live',
  'on_hold',
  'filled',
  'cancelled',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  changes_requested: 'Changes requested',
  live: 'Live',
  on_hold: 'On hold',
  filled: 'Filled',
  cancelled: 'Cancelled',
};

export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = ['filled', 'cancelled'];
/** Before approval: the requester can still edit, submit or withdraw. */
export const PRE_LIVE_JOB_STATUSES: readonly JobStatus[] = [
  'draft',
  'pending_approval',
  'changes_requested',
];

/** What a client sees (FR-CLI-05). Filled and Cancelled both read as Closed. */
export const CLIENT_JOB_STATUSES = [
  'draft',
  'pending_approval',
  'changes_requested',
  'live',
  'on_hold',
  'closed',
] as const;
export type ClientJobStatus = (typeof CLIENT_JOB_STATUSES)[number];

export const CLIENT_JOB_STATUS_LABEL: Record<ClientJobStatus, string> = {
  draft: 'Draft',
  pending_approval: 'Pending approval',
  changes_requested: 'Changes requested',
  live: 'Live',
  on_hold: 'On hold',
  closed: 'Closed',
};

export function clientJobStatus(status: JobStatus): ClientJobStatus {
  return status === 'filled' || status === 'cancelled' ? 'closed' : status;
}

export const JOB_ACTIONS = [
  'submit',
  'approve',
  'request_changes',
  'pause',
  'resume',
  'close',
] as const;
export type JobAction = (typeof JOB_ACTIONS)[number];

/** How a job ended. Filled needs the job to have gone live. */
export const JOB_CLOSE_OUTCOMES = ['filled', 'cancelled'] as const;
export type JobCloseOutcome = (typeof JOB_CLOSE_OUTCOMES)[number];

export const JOB_SOURCES = ['client', 'internal'] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

export const WORK_MODES = ['onsite', 'hybrid', 'remote'] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export const WORK_MODE_LABEL: Record<WorkMode, string> = {
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
};

export const EMPLOYMENT_TYPES = ['full_time', 'contract', 'internship', 'part_time'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export const EMPLOYMENT_TYPE_LABEL: Record<EmploymentType, string> = {
  full_time: 'Full-time',
  contract: 'Contract',
  internship: 'Internship',
  part_time: 'Part-time',
};

export const JOB_VISIBILITIES = ['public', 'confidential', 'internal'] as const;
export type JobVisibility = (typeof JOB_VISIBILITIES)[number];
export const JOB_VISIBILITY_LABEL: Record<JobVisibility, string> = {
  public: 'Public',
  confidential: 'Confidential',
  internal: 'Internal only',
};
/** Clients choose whether their name shows; "internal" (off the job board) is our call. */
export const CLIENT_JOB_VISIBILITIES = ['public', 'confidential'] as const;

export const JOB_PRIORITIES = ['low', 'normal', 'high', 'urgent'] as const;
export type JobPriority = (typeof JOB_PRIORITIES)[number];
export const JOB_PRIORITY_LABEL: Record<JobPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export const QUESTION_TYPES = ['yes_no', 'text', 'number', 'choice'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];
export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  yes_no: 'Yes / No',
  text: 'Short answer',
  number: 'Number',
  choice: 'Multiple choice',
};

export const ASSIGNMENT_ROLES = ['recruiter', 'screener', 'lead'] as const;
export type AssignmentRole = (typeof ASSIGNMENT_ROLES)[number];
export const ASSIGNMENT_ROLE_LABEL: Record<AssignmentRole, string> = {
  recruiter: 'Recruiter',
  screener: 'Screener',
  lead: 'Lead',
};

// ── Limits ──

export const JOB_LIMITS = {
  skills: 30,
  locations: 10,
  questions: 10,
  choiceOptions: 10,
  assignments: 30,
  descriptionChars: 50_000,
  /** Plain-text characters a JD needs, so "TBD" never goes live. */
  descriptionMinText: 50,
  maxExpMonths: 50 * 12,
  /** ₹1,000 crore a year, in paise; anything above is a typo. */
  maxCtcPaise: 1_000_000_000_000,
  openings: 999,
} as const;

/** The text of an HTML fragment, for length checks and search snippets. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/h[1-6]|\/blockquote)\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

// ── Request pieces ──

const title = z.string().trim().min(3, 'Enter the job title').max(200);
const description = z
  .string()
  .max(JOB_LIMITS.descriptionChars, 'The description is too long')
  .refine(
    (html) => htmlToText(html).length >= JOB_LIMITS.descriptionMinText,
    `Describe the role in at least ${JOB_LIMITS.descriptionMinText} characters`,
  );
const months = z.number().int().min(0).max(JOB_LIMITS.maxExpMonths);
const paise = z.number().int().min(0).max(JOB_LIMITS.maxCtcPaise);
const openings = z.number().int().min(1, 'At least one opening').max(JOB_LIMITS.openings);
const closesAt = z.iso.datetime({ offset: true }).nullable();
const slaHours = z
  .number()
  .int()
  .min(1)
  .max(24 * 90)
  .nullable();

export const JobSkillInputSchema = z.object({
  skillId: MasterIdSchema,
  isMustHave: z.boolean().default(false),
  weight: z.number().int().min(1).max(5).default(3),
});
export type JobSkillInput = z.output<typeof JobSkillInputSchema>;

const skills = z
  .array(JobSkillInputSchema)
  .min(1, 'Add at least one skill')
  .max(JOB_LIMITS.skills, `Up to ${JOB_LIMITS.skills} skills`)
  .refine(
    (list) => new Set(list.map((s) => s.skillId)).size === list.length,
    'Each skill can be added once',
  );

const locationIds = z
  .array(MasterIdSchema)
  .max(JOB_LIMITS.locations, `Up to ${JOB_LIMITS.locations} locations`)
  .refine((list) => new Set(list).size === list.length, 'Each location can be added once');

const optionText = z.string().trim().min(1).max(200);

export const ScreeningQuestionInputSchema = z
  .object({
    prompt: z.string().trim().min(5, 'Write the question').max(500),
    type: z.enum(QUESTION_TYPES),
    options: z.array(optionText).max(JOB_LIMITS.choiceOptions).optional(),
    isRequired: z.boolean().default(true),
    isKnockout: z.boolean().default(false),
    /**
     * Knockout rule: yes_no → "yes" | "no"; number → the minimum accepted value; choice → the
     * accepted options. Text answers cannot knock out.
     */
    expectedAnswer: z.union([z.string().trim().max(200), z.array(optionText)]).optional(),
  })
  .superRefine((q, ctx) => {
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });

    if (q.type === 'choice') {
      const options = q.options ?? [];
      if (options.length < 2) fail('options', 'Add at least two choices');
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
        fail('options', 'Choices must be different');
      }
    } else if (q.options && q.options.length > 0) {
      fail('options', 'Only multiple-choice questions have choices');
    }

    if (!q.isKnockout) {
      if (q.expectedAnswer !== undefined)
        fail('expectedAnswer', 'Only knockout questions have an expected answer');
      return;
    }
    const expected = q.expectedAnswer;
    switch (q.type) {
      case 'text':
        fail('isKnockout', 'Short-answer questions cannot be knockout questions');
        break;
      case 'yes_no':
        if (expected !== 'yes' && expected !== 'no') fail('expectedAnswer', 'Choose Yes or No');
        break;
      case 'number':
        if (typeof expected !== 'string' || !/^\d+(\.\d+)?$/.test(expected)) {
          fail('expectedAnswer', 'Enter the minimum accepted number');
        }
        break;
      case 'choice':
        if (
          !Array.isArray(expected) ||
          expected.length === 0 ||
          expected.some((answer) => !(q.options ?? []).includes(answer))
        ) {
          fail('expectedAnswer', 'Pick the accepted choices');
        }
        break;
    }
  });
export type ScreeningQuestionInput = z.output<typeof ScreeningQuestionInputSchema>;

const questions = z
  .array(ScreeningQuestionInputSchema)
  .max(JOB_LIMITS.questions, `Up to ${JOB_LIMITS.questions} questions`);

// ── Create / update ──

const jobFields = {
  title,
  description,
  minExpMonths: months,
  maxExpMonths: months,
  minCtcPaise: paise.nullable().default(null),
  maxCtcPaise: paise.nullable().default(null),
  openings: openings.default(1),
  workMode: z.enum(WORK_MODES),
  employmentType: z.enum(EMPLOYMENT_TYPES).default('full_time'),
  closesAt: closesAt.default(null),
  skills,
  locationIds: locationIds.default([]),
  questions: questions.default([]),
};

interface RangeFields {
  minExpMonths?: number | undefined;
  maxExpMonths?: number | undefined;
  minCtcPaise?: number | null | undefined;
  maxCtcPaise?: number | null | undefined;
  workMode?: WorkMode | undefined;
  locationIds?: string[] | undefined;
}

/** Cross-field rules shared by create and update (update checks what it was sent). */
function checkRanges(job: RangeFields, ctx: z.RefinementCtx): void {
  if (
    job.minExpMonths !== undefined &&
    job.maxExpMonths !== undefined &&
    job.maxExpMonths < job.minExpMonths
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxExpMonths'],
      message: 'Maximum experience must be at least the minimum',
    });
  }
  if (job.minCtcPaise != null && job.maxCtcPaise != null && job.maxCtcPaise < job.minCtcPaise) {
    ctx.addIssue({
      code: 'custom',
      path: ['maxCtcPaise'],
      message: 'Maximum CTC must be at least the minimum',
    });
  }
  if (
    job.workMode !== undefined &&
    job.workMode !== 'remote' &&
    job.locationIds !== undefined &&
    job.locationIds.length === 0
  ) {
    ctx.addIssue({
      code: 'custom',
      path: ['locationIds'],
      message: 'Add at least one location, or set the work mode to Remote',
    });
  }
}

/** FR-CLI-03: a client creates a requisition for their own company. */
export const CreateClientJobRequestSchema = z
  .object({ ...jobFields, visibility: z.enum(CLIENT_JOB_VISIBILITIES).default('public') })
  .superRefine(checkRanges);
export type CreateClientJobRequest = z.output<typeof CreateClientJobRequestSchema>;
export type CreateClientJobInput = z.input<typeof CreateClientJobRequestSchema>;

const internalFields = {
  visibility: z.enum(JOB_VISIBILITIES).default('public'),
  priority: z.enum(JOB_PRIORITIES).default('normal'),
  slaHours: slaHours.default(null),
};

/** FR-REC-02: our team creates a job on a client's behalf. */
export const CreateInternalJobRequestSchema = z
  .object({
    clientOrgId: z.string().length(26, 'Choose the client'),
    ...jobFields,
    ...internalFields,
  })
  .superRefine(checkRanges);
export type CreateInternalJobRequest = z.output<typeof CreateInternalJobRequestSchema>;
export type CreateInternalJobInput = z.input<typeof CreateInternalJobRequestSchema>;

const updateFields = {
  version: z.number().int().positive(),
  title: title.optional(),
  description: description.optional(),
  minExpMonths: months.optional(),
  maxExpMonths: months.optional(),
  minCtcPaise: paise.nullable().optional(),
  maxCtcPaise: paise.nullable().optional(),
  openings: openings.optional(),
  workMode: z.enum(WORK_MODES).optional(),
  employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
  closesAt: closesAt.optional(),
  skills: skills.optional(),
  locationIds: locationIds.optional(),
  questions: questions.optional(),
};

export const UpdateClientJobRequestSchema = z
  .object({ ...updateFields, visibility: z.enum(CLIENT_JOB_VISIBILITIES).optional() })
  .superRefine(checkRanges);
export type UpdateClientJobRequest = z.output<typeof UpdateClientJobRequestSchema>;
export type UpdateClientJobInput = z.input<typeof UpdateClientJobRequestSchema>;

export const UpdateInternalJobRequestSchema = z
  .object({
    ...updateFields,
    visibility: z.enum(JOB_VISIBILITIES).optional(),
    priority: z.enum(JOB_PRIORITIES).optional(),
    slaHours: slaHours.optional(),
  })
  .superRefine(checkRanges);
export type UpdateInternalJobRequest = z.output<typeof UpdateInternalJobRequestSchema>;
export type UpdateInternalJobInput = z.input<typeof UpdateInternalJobRequestSchema>;

// ── Transitions ──

const note = z.string().trim().max(1000);

/** submit, approve, pause, resume: optional note. */
export const JobTransitionRequestSchema = z.object({
  version: z.number().int().positive(),
  note: note.optional(),
});
export type JobTransitionRequest = z.output<typeof JobTransitionRequestSchema>;

/** The approver says what to change; the requester sees the note. */
export const RequestJobChangesRequestSchema = z.object({
  version: z.number().int().positive(),
  note: note.min(5, 'Say what needs to change'),
});
export type RequestJobChangesRequest = z.output<typeof RequestJobChangesRequestSchema>;

export const CloseJobRequestSchema = z.object({
  version: z.number().int().positive(),
  outcome: z.enum(JOB_CLOSE_OUTCOMES),
  /** A reason code with category job_closure. */
  reasonCodeId: MasterIdSchema,
  note: note.optional(),
});
export type CloseJobRequest = z.output<typeof CloseJobRequestSchema>;

/** Approvers with their own job can submit and approve in one step (two history rows). */
export const PublishJobRequestSchema = JobTransitionRequestSchema;

// ── Assignments ──

export const SetJobAssignmentsRequestSchema = z.object({
  version: z.number().int().positive(),
  assignments: z
    .array(z.object({ userId: z.string().length(26), role: z.enum(ASSIGNMENT_ROLES) }))
    .max(JOB_LIMITS.assignments)
    .refine(
      (list) => new Set(list.map((a) => a.userId)).size === list.length,
      'Each person can have one role on a job',
    ),
});
export type SetJobAssignmentsRequest = z.output<typeof SetJobAssignmentsRequestSchema>;

/** People who can take a job role, for the assignment picker. */
export const ListAssigneesQuerySchema = z.object({
  role: z.enum(ASSIGNMENT_ROLES),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListAssigneesQuery = z.output<typeof ListAssigneesQuerySchema>;

export interface AssigneeOption {
  user: PersonRef;
  /** System role keys, e.g. ["recruiter"], shown as a hint. */
  roles: string[];
}

/** Clients a job can be raised for, for the client picker on internal jobs. */
export const ListJobClientsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListJobClientsQuery = z.output<typeof ListJobClientsQuerySchema>;

export interface JobClientOption {
  id: string;
  name: string;
}

// ── Lists ──

/** Comma-separated statuses, e.g. ?status=live,on_hold */
const statusList = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((raw) =>
      raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(values)).min(1).max(values.length));

export const ListInternalJobsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: statusList(JOB_STATUSES).optional(),
  clientOrgId: z.string().length(26).optional(),
  /** "me": jobs I am assigned to. */
  assigned: z.enum(['me']).optional(),
  priority: z.enum(JOB_PRIORITIES).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListInternalJobsQuery = z.output<typeof ListInternalJobsQuerySchema>;

export const ListClientJobsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: statusList(CLIENT_JOB_STATUSES).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListClientJobsQuery = z.output<typeof ListClientJobsQuerySchema>;

// ── Responses ──

export interface JobPlace {
  id: string;
  name: string;
  /** The state of a city. */
  hint?: string;
}

export interface JobSkillItem {
  id: string;
  name: string;
  isMustHave: boolean;
  weight: number;
}

export interface ScreeningQuestionItem {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
  isKnockout: boolean;
  expectedAnswer: string | string[] | null;
}

export interface JobHistoryItem {
  id: string;
  action: JobAction | 'create' | 'clone';
  fromStatus: JobStatus | null;
  toStatus: JobStatus;
  reason: { id: string; name: string } | null;
  note: string | null;
  actor: PersonRef | null;
  actorType: 'internal' | 'client' | 'system';
  at: string;
}

export interface JobAssignmentItem {
  user: PersonRef;
  role: AssignmentRole;
  assignedAt: string;
}

/** What the signed-in user may do with the job right now; UI hint only, the API re-checks. */
export interface JobPermissions {
  edit: boolean;
  actions: JobAction[];
  assign: boolean;
  clone: boolean;
}

interface JobBase {
  id: string;
  title: string;
  slug: string;
  source: JobSource;
  client: { id: string; name: string };
  workMode: WorkMode;
  employmentType: EmploymentType;
  openings: number;
  minExpMonths: number;
  maxExpMonths: number;
  minCtcPaise: number | null;
  maxCtcPaise: number | null;
  locations: JobPlace[];
  visibility: JobVisibility;
  closesAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface ClientJobListItem extends JobBase {
  status: ClientJobStatus;
}

export interface InternalJobListItem extends JobBase {
  status: JobStatus;
  priority: JobPriority;
  slaHours: number | null;
  assignees: JobAssignmentItem[];
}

interface JobDetailExtras {
  description: string;
  skills: JobSkillItem[];
  questions: ScreeningQuestionItem[];
  createdBy: PersonRef | null;
  submittedAt: string | null;
  approvedAt: string | null;
  closedAt: string | null;
  closeReason: { id: string; name: string } | null;
  clonedFromId: string | null;
  history: JobHistoryItem[];
  can: JobPermissions;
}

export interface ClientJobDetail extends ClientJobListItem, JobDetailExtras {}

export interface InternalJobDetail extends InternalJobListItem, JobDetailExtras {
  approvedBy: PersonRef | null;
}

/** FR-REC-04 workload: open jobs per person, by role. */
export interface JobWorkloadItem {
  user: PersonRef;
  recruiter: number;
  screener: number;
  lead: number;
  live: number;
  onHold: number;
  /** Openings across their live jobs. */
  openings: number;
}
