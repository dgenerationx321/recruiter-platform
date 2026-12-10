import { z } from 'zod';

// ── Asynchronous AI voice interview (docs/prd.md §6.1 "AI voice/video interview", v2+) ──

export const VOICE_STATUSES = ['sent', 'in_progress', 'completed', 'expired', 'cancelled'] as const;
export type VoiceStatus = (typeof VOICE_STATUSES)[number];
export const VOICE_STATUS_LABEL: Record<VoiceStatus, string> = {
  sent: 'Sent, not started',
  in_progress: 'Recording',
  completed: 'Completed',
  expired: 'Expired',
  cancelled: 'Replaced',
};

export const VOICE_LIMITS = {
  questions: 5,
  promptChars: 300,
  /** Longest answer, in seconds. */
  answerSeconds: 180,
  answerBytes: 8 * 1024 * 1024,
  days: 7,
} as const;

/** Questions a recruiter starts from; they edit them before sending. */
export function defaultVoiceQuestions(jobTitle: string): string[] {
  return [
    'Tell us about yourself and the work you do now.',
    `Describe a piece of work you are proud of that fits the ${jobTitle} role. What was your part, and what changed because of it?`,
    'Why are you interested in this role, and when could you join?',
  ];
}

export const SendVoiceInterviewSchema = z.object({
  questions: z
    .array(z.string().trim().min(10, 'Write the question in full').max(VOICE_LIMITS.promptChars))
    .min(1)
    .max(VOICE_LIMITS.questions),
});
export type SendVoiceInterviewRequest = z.output<typeof SendVoiceInterviewSchema>;

export const VoiceAnswerMetaSchema = z.object({
  /** As measured by the recorder; capped server-side. */
  durationSec: z.coerce.number().int().min(1).max(VOICE_LIMITS.answerSeconds),
});

/** What the candidate's page loads. */
export interface PublicVoiceInterview {
  status: VoiceStatus;
  candidateFirstName: string | null;
  jobTitle: string;
  company: string | null;
  questions: { no: number; prompt: string; answered: boolean }[];
  expiresAt: string;
}

export const TRANSCRIPT_STATUSES = ['pending', 'done', 'unavailable', 'failed'] as const;
export type TranscriptStatus = (typeof TRANSCRIPT_STATUSES)[number];

/** The AI's read of the transcripts, checked before it is stored. */
export const VoiceAssessmentSchema = z.object({
  /** 1–5; null when there was nothing to assess (no transcripts). */
  communication: z.number().int().min(1).max(5).nullable(),
  relevance: z.number().int().min(1).max(5).nullable(),
  summary: z.string().trim().min(1).max(600),
  strengths: z.array(z.string().trim().min(1).max(200)).max(5),
  concerns: z.array(z.string().trim().min(1).max(200)).max(5),
  recommendation: z.enum(['progress', 'review', 'hold']),
});
export type VoiceAssessment = z.output<typeof VoiceAssessmentSchema>;

export interface InternalVoiceInterview {
  id: string;
  status: VoiceStatus;
  sentAt: string;
  completedAt: string | null;
  expiresAt: string;
  answers: {
    id: string;
    no: number;
    prompt: string;
    durationSec: number | null;
    transcript: string | null;
    transcriptStatus: TranscriptStatus | null;
    /** False until a recording exists and has passed the virus scan. */
    audioReady: boolean;
  }[];
  assessment: VoiceAssessment | null;
  assessmentMode: 'ai' | 'rules' | null;
}

/** Recordings the browser may send, read from their bytes. */
export function detectAudioType(bytes: Uint8Array): { ext: string; mime: string } | null {
  const at = (i: number, ...b: number[]) => b.every((v, j) => bytes[i + j] === v);
  if (at(0, 0x1a, 0x45, 0xdf, 0xa3)) return { ext: 'webm', mime: 'audio/webm' };
  if (at(0, 0x4f, 0x67, 0x67, 0x53)) return { ext: 'ogg', mime: 'audio/ogg' };
  if (at(4, 0x66, 0x74, 0x79, 0x70)) return { ext: 'm4a', mime: 'audio/mp4' };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x41, 0x56, 0x45)) {
    return { ext: 'wav', mime: 'audio/wav' };
  }
  if (at(0, 0x49, 0x44, 0x33) || at(0, 0xff, 0xfb) || at(0, 0xff, 0xf3)) {
    return { ext: 'mp3', mime: 'audio/mpeg' };
  }
  return null;
}
