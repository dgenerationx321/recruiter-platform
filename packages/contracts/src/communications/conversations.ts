import { z } from 'zod';
import type { FileScanStatus } from '../candidates/candidates';

// ── Messages between a candidate and our team, per application (FR-CAN-14) ──

export const CONVERSATION_LIMITS = {
  bodyChars: 2_000,
  /** Same as a resume: PDF, DOC or DOCX up to 5 MB. */
  attachmentBytes: 5 * 1024 * 1024,
} as const;

/** The text part of a post; a file may come with it as multipart `file`. */
export const PostMessageRequestSchema = z.object({
  body: z.string().trim().max(CONVERSATION_LIMITS.bodyChars).default(''),
});
export type PostMessageRequest = z.output<typeof PostMessageRequestSchema>;

export interface ConversationAttachment {
  name: string;
  size: number;
  scanStatus: FileScanStatus;
}

export interface ConversationMessage {
  id: string;
  /** Who wrote it, from the reader's point of view. */
  from: 'candidate' | 'team';
  /** The writer's name (our team member's, or the candidate's). */
  author: string | null;
  body: string;
  attachment: ConversationAttachment | null;
  createdAt: string;
  /** The other side has opened the conversation since. */
  read: boolean;
}

export interface Conversation {
  applicationId: string;
  job: { title: string; company: string | null };
  candidate: { id: string; fullName: string | null };
  messages: ConversationMessage[];
  /** False once the application is closed: the history stays, new posts are refused. */
  canPost: boolean;
}

/** The candidate's conversations, newest activity first. */
export interface ConversationSummary {
  applicationId: string;
  job: { title: string; company: string | null };
  lastMessage: { from: 'candidate' | 'team'; body: string; at: string } | null;
  unread: number;
}
