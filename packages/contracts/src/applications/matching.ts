import { z } from 'zod';
import type { ApplicationCandidate } from './applications';

// ── "Find the best candidates in our database for this job" (FR-REC-06) ──

export const MatchQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).catch(20).default(20),
});
export type MatchQuery = z.output<typeof MatchQuerySchema>;

export interface JobMatch {
  candidate: ApplicationCandidate;
  /** 0–100: how well the profile covers what the job asks for. */
  score: number;
  /** Why it ranks: matched skills, experience, location. */
  reasons: string[];
  /** Must-have skills the profile does not show. */
  missing: string[];
}
