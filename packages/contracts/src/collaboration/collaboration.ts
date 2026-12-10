import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── Tasks and reminders (FR-REC-15) ──

export const TASK_KINDS = ['call', 'follow_up', 'interview', 'client', 'other'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];
export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  call: 'Call',
  follow_up: 'Follow-up',
  interview: 'Interview',
  client: 'Client',
  other: 'Other',
};

export const TASK_STATUSES = ['open', 'done', 'cancelled'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** What a task or comment is about. */
export const SUBJECT_TYPES = ['application', 'job', 'candidate'] as const;
export type SubjectType = (typeof SUBJECT_TYPES)[number];

const ulid = z.string().length(26);
const subject = z
  .object({ type: z.enum(SUBJECT_TYPES), id: ulid })
  .nullable()
  .default(null);

export const CreateTaskRequestSchema = z.object({
  title: z.string().trim().min(3, 'Say what needs doing').max(160),
  kind: z.enum(TASK_KINDS).default('other'),
  dueAt: z.iso.datetime({ offset: true }),
  /** Defaults to the person creating it. */
  assigneeId: ulid.optional(),
  note: z
    .string()
    .trim()
    .max(1_000)
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .default(null),
  subject,
});
export type CreateTaskRequest = z.output<typeof CreateTaskRequestSchema>;
export type CreateTaskInput = z.input<typeof CreateTaskRequestSchema>;

export const ListTasksQuerySchema = z.object({
  scope: z.enum(['mine', 'created', 'subject']).catch('mine').default('mine'),
  status: z.enum(TASK_STATUSES).catch('open').default('open'),
  subjectType: z.enum(SUBJECT_TYPES).optional(),
  subjectId: ulid.optional(),
});
export type ListTasksQuery = z.output<typeof ListTasksQuerySchema>;

export interface TaskItem {
  id: string;
  title: string;
  kind: TaskKind;
  status: TaskStatus;
  dueAt: string;
  overdue: boolean;
  note: string | null;
  assignee: PersonRef | null;
  createdBy: PersonRef | null;
  /** System tasks (e.g. a client question) have no creator. */
  automatic: boolean;
  subject: { type: SubjectType; id: string; label: string; href: string } | null;
  doneAt: string | null;
  can: { complete: boolean; reopen: boolean; cancel: boolean };
}

/** Before a scheduled interview, reminders go out this long ahead (FR-REC-15). */
export const INTERVIEW_REMINDER_HOURS = 24;

// ── Comments and mentions (FR-PLT-06, FR-CLI-11) ──

/** internal: our team only. shared: our team and the client (jobs and applications only). */
export const COMMENT_VISIBILITIES = ['internal', 'shared'] as const;
export type CommentVisibility = (typeof COMMENT_VISIBILITIES)[number];

export const COMMENT_LIMITS = { bodyChars: 3_000, mentions: 10 } as const;

export const PostCommentRequestSchema = z.object({
  subject: z.object({ type: z.enum(SUBJECT_TYPES), id: ulid }),
  body: z.string().trim().min(1, 'Write a comment').max(COMMENT_LIMITS.bodyChars),
  visibility: z.enum(COMMENT_VISIBILITIES).default('internal'),
  mentionIds: z
    .array(ulid)
    .max(COMMENT_LIMITS.mentions)
    .refine((ids) => new Set(ids).size === ids.length, 'Mention each person once')
    .default([]),
});
export type PostCommentRequest = z.output<typeof PostCommentRequestSchema>;
export type PostCommentInput = z.input<typeof PostCommentRequestSchema>;

export const ListCommentsQuerySchema = z.object({
  subjectType: z.enum(SUBJECT_TYPES),
  subjectId: ulid,
});
export type ListCommentsQuery = z.output<typeof ListCommentsQuerySchema>;

export interface CommentItem {
  id: string;
  body: string;
  visibility: CommentVisibility;
  author: PersonRef | null;
  /** Who wrote it: our team or the client. */
  authorSide: 'team' | 'client';
  mentions: PersonRef[];
  createdAt: string;
  can: { delete: boolean };
}

export interface CommentThread {
  comments: CommentItem[];
  /** People who can be @mentioned here. */
  mentionable: PersonRef[];
  /** Whether a shared (client-visible) comment is possible on this subject. */
  canShare: boolean;
}
