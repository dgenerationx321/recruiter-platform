import { z } from 'zod';
import type { QuestionType } from '../jobs/jobs';

// ── Pre-screen chat (docs/prd.md §6.3 "Pre-screen chatbot", v2) ──

export const PRESCREEN_STATUSES = [
  'sent',
  'in_progress',
  'completed',
  'expired',
  'cancelled',
] as const;
export type PreScreenStatus = (typeof PRESCREEN_STATUSES)[number];
export const PRESCREEN_STATUS_LABEL: Record<PreScreenStatus, string> = {
  sent: 'Sent, not started',
  in_progress: 'Answering',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Replaced',
};
/** Links work for a week. */
export const PRESCREEN_DAYS = 7;

export interface PreScreenTurn {
  role: 'bot' | 'candidate';
  text: string;
  at: string;
}

export interface PreScreenQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
}

/** What the candidate's chat page loads; knockout rules never leave the server. */
export interface PublicPreScreen {
  status: PreScreenStatus;
  candidateFirstName: string | null;
  jobTitle: string;
  company: string | null;
  questions: PreScreenQuestion[];
  transcript: PreScreenTurn[];
  /** The question the bot is waiting on; null when done. */
  nextQuestionId: string | null;
  expiresAt: string;
}

export const PreScreenAnswerRequestSchema = z.object({
  questionId: z.string().regex(/^\d+$/),
  /** Empty skips an optional question. */
  answer: z.string().trim().max(2_000),
});
export type PreScreenAnswerRequest = z.output<typeof PreScreenAnswerRequestSchema>;

/** The AI's note for the recruiter, checked before it is stored. */
export const PreScreenSummarySchema = z.object({
  headline: z.string().trim().min(1).max(200),
  strengths: z.array(z.string().trim().min(1).max(200)).max(5),
  concerns: z.array(z.string().trim().min(1).max(200)).max(5),
  recommendation: z.enum(['progress', 'review', 'hold']),
});
export type PreScreenSummary = z.output<typeof PreScreenSummarySchema>;
export const PRESCREEN_RECOMMENDATION_LABEL: Record<PreScreenSummary['recommendation'], string> = {
  progress: 'Worth a call',
  review: 'Needs a closer look',
  hold: 'Does not meet a must-have',
};

export interface InternalPreScreen {
  id: string;
  status: PreScreenStatus;
  sentAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string;
  transcript: PreScreenTurn[];
  answers: Array<{ prompt: string; answer: string; passed: boolean | null }>;
  knockoutFailed: boolean;
  summary: PreScreenSummary | null;
  /** ai | rules; null until summarised. */
  summaryMode: 'ai' | 'rules' | null;
}

/** The bot's words, so the chat reads the same in the browser and in stored transcripts. */
export const preScreenCopy = {
  greeting: (firstName: string | null, jobTitle: string, company: string | null) =>
    `Hi${firstName ? ` ${firstName}` : ''}! Thanks for your interest in the ${jobTitle} role${
      company ? ` at ${company}` : ''
    }. I have a few quick questions; it takes about two minutes.`,
  question: (q: Pick<PreScreenQuestion, 'prompt' | 'isRequired'>) =>
    q.isRequired ? q.prompt : `${q.prompt} (optional)`,
  skipped: 'Skipped',
  closing:
    'Thank you, that is everything. Your recruiter will look at your answers and get back to you.',
};
