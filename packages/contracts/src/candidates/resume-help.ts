import { z } from 'zod';
import { UlidSchema } from '../ids/ulid';

/**
 * FR-CAN-12: AI help with a resume. The ATS score is counted, not guessed: how many of the
 * job's skills the profile shows. The model only rewrites wording (summary and bullets).
 */
export const RESUME_HELP_LIMITS = {
  /** Requests per candidate per day; each is a model call. */
  perDay: 10,
  bullets: 6,
  tips: 6,
  summaryChars: 600,
  bulletChars: 300,
} as const;

export const ResumeHelpRequestSchema = z.object({
  /** A job to measure against; without one only the wording is improved. */
  jobId: UlidSchema.nullable().default(null),
});
export type ResumeHelpRequest = z.output<typeof ResumeHelpRequestSchema>;
export type ResumeHelpInput = z.input<typeof ResumeHelpRequestSchema>;

/** What the model returns; checked before it is stored. */
export const ResumeRewriteSchema = z.object({
  summary: z.string().trim().min(20).max(RESUME_HELP_LIMITS.summaryChars),
  bullets: z
    .array(
      z.object({
        original: z.string().trim().min(1).max(RESUME_HELP_LIMITS.bulletChars),
        improved: z.string().trim().min(1).max(RESUME_HELP_LIMITS.bulletChars),
      }),
    )
    .max(RESUME_HELP_LIMITS.bullets),
  tips: z.array(z.string().trim().min(5).max(200)).max(RESUME_HELP_LIMITS.tips),
});
export type ResumeRewrite = z.output<typeof ResumeRewriteSchema>;

export interface AtsMatch {
  /** 0–100: must-have skills count double. */
  score: number;
  matched: string[];
  missing: string[];
  /** Missing skills the job marks as must-have. */
  missingMustHave: string[];
}

export interface ResumeHelpResult {
  ats: AtsMatch | null;
  rewrite: ResumeRewrite;
}

export const RESUME_HELP_STATUSES = ['pending', 'ready', 'failed'] as const;
export type ResumeHelpStatus = (typeof RESUME_HELP_STATUSES)[number];

export interface ResumeHelpItem {
  id: string;
  status: ResumeHelpStatus;
  /** ai: written by the model; rules: built-in suggestions when AI is off or failed. */
  mode: 'ai' | 'rules' | null;
  job: { id: string; title: string } | null;
  result: ResumeHelpResult | null;
  createdAt: string;
}

/**
 * The ATS score: each required skill found in the profile counts 1, a must-have 2, over the
 * total. Matching ignores case, spaces and dots ("Node.js" = "nodejs").
 */
export function atsMatch(
  jobSkills: readonly { name: string; mustHave: boolean }[],
  profileText: string,
  profileSkills: readonly string[],
): AtsMatch | null {
  if (jobSkills.length === 0) return null;
  const norm = (s: string) => s.toLowerCase().replace(/[\s.\-_]+/g, '');
  const have = new Set(profileSkills.map(norm));
  const text = norm(profileText);
  let got = 0;
  let total = 0;
  const matched: string[] = [];
  const missing: string[] = [];
  const missingMustHave: string[] = [];
  for (const s of jobSkills) {
    const weight = s.mustHave ? 2 : 1;
    total += weight;
    const key = norm(s.name);
    if (key && (have.has(key) || text.includes(key))) {
      got += weight;
      matched.push(s.name);
    } else {
      missing.push(s.name);
      if (s.mustHave) missingMustHave.push(s.name);
    }
  }
  return { score: Math.round((got / total) * 100), matched, missing, missingMustHave };
}
