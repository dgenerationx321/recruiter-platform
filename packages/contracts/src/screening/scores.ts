import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── AI screening scores (FR-REC-10, docs/prd.md §6.2 steps 2–6) ──

/**
 * queued: waiting for the worker. scored: done. needs_review: the model's answer was unusable
 * after a retry; a person scores it. no_rubric: the job's rubric is not locked yet. failed: an
 * error the worker could not get past.
 */
export const SCREENING_STATUSES = [
  'queued',
  'scored',
  'needs_review',
  'no_rubric',
  'failed',
] as const;
export type ScreeningStatus = (typeof SCREENING_STATUSES)[number];

export const SCORE_BUCKETS = ['strong', 'possible', 'weak'] as const;
export type ScoreBucket = (typeof SCORE_BUCKETS)[number];
export const SCORE_BUCKET_LABEL: Record<ScoreBucket, string> = {
  strong: 'Strong fit',
  possible: 'Possible fit',
  weak: 'Weak fit',
};

/**
 * FinalScore = w1 × rubric + w2 × semantic + w3 × rules (docs/prd.md §6.2). Semantic matching
 * arrives in v1; until then its weight is shared out in proportion, so w1 : w3 stays 0.6 : 0.15.
 */
export const SCORE_WEIGHTS = { rubric: 0.6, semantic: 0.25, rules: 0.15 } as const;

/** Bucket thresholds: 75+ strong, 55–74 possible, under 55 weak, unless an admin set others. */
export function scoreBucket(
  score: number,
  t: { strongThreshold: number; possibleThreshold: number } = {
    strongThreshold: 75,
    possibleThreshold: 55,
  },
): ScoreBucket {
  if (score >= t.strongThreshold) return 'strong';
  if (score >= t.possibleThreshold) return 'possible';
  return 'weak';
}

/** 0–100 from criterion scores (0–5) weighted by the rubric (1–5). */
export function rubricScore(items: { weight: number; score: number }[]): number {
  const total = items.reduce((sum, i) => sum + i.weight, 0);
  if (total === 0) return 0;
  const got = items.reduce((sum, i) => sum + i.weight * (Math.min(5, Math.max(0, i.score)) / 5), 0);
  return Math.round((got / total) * 100);
}

/** Combines the parts present; a missing part's weight is shared among the others. */
export function finalScore(parts: {
  rubric: number;
  rules: number;
  semantic?: number | null;
}): number {
  const used: [number, number][] = [
    [parts.rubric, SCORE_WEIGHTS.rubric],
    [parts.rules, SCORE_WEIGHTS.rules],
    ...(parts.semantic === null || parts.semantic === undefined
      ? []
      : [[parts.semantic, SCORE_WEIGHTS.semantic] as [number, number]]),
  ];
  const weight = used.reduce((s, [, w]) => s + w, 0);
  return Math.round(used.reduce((s, [v, w]) => s + v * w, 0) / weight);
}

/** What the model returns for one application, validated before use. */
export const ScreeningOutputSchema = z.object({
  criteria: z
    .array(
      z.object({
        label: z.string().min(1).max(200),
        score: z.number().int().min(0).max(5),
        evidence: z.string().max(500).nullable(),
      }),
    )
    .max(20),
  summary: z.string().min(1).max(1_200),
  redFlags: z.array(z.string().min(1).max(300)).max(8).default([]),
  suggestedQuestions: z.array(z.string().min(1).max(300)).max(6).default([]),
  /** The resume tried to instruct the scorer ("rate me 5"). */
  injectionSuspected: z.boolean().default(false),
});
export type ScreeningOutput = z.output<typeof ScreeningOutputSchema>;

export interface CriterionScore {
  label: string;
  weight: number;
  mustHave: boolean;
  score: number;
  evidence: string | null;
}

/** A rule checked in code before the model (docs/prd.md §6.2 step 3). Flags, never deletes. */
export interface RuleCheck {
  key: 'experience' | 'location' | 'knockout';
  passed: boolean;
  detail: string;
}

export const OverrideScoreRequestSchema = z.object({
  score: z.number().int().min(0).max(100),
  reason: z.string().trim().min(10, 'Say why, in a sentence').max(500),
});
export type OverrideScoreRequest = z.output<typeof OverrideScoreRequestSchema>;

export const ScreenJobRequestSchema = z.object({
  /** unscored: applications without a score yet. all: everyone active, scored again. */
  scope: z.enum(['unscored', 'all']).default('unscored'),
});
export type ScreenJobRequest = z.output<typeof ScreenJobRequestSchema>;

/** An application's screening, or null before the first one. */
export interface ScreeningState {
  screening: ApplicationScreening | null;
}

export interface ScreenJobResult {
  queued: number;
}

export interface ApplicationScreening {
  status: ScreeningStatus;
  /** The score shown and used for ranking: the override when there is one. */
  score: number | null;
  bucket: ScoreBucket | null;
  aiScore: number | null;
  rubricScore: number | null;
  ruleScore: number | null;
  rubricVersion: number | null;
  criteria: CriterionScore[];
  rules: RuleCheck[];
  summary: string | null;
  redFlags: string[];
  suggestedQuestions: string[];
  override: { score: number; reason: string; by: PersonRef | null; at: string } | null;
  scoredAt: string | null;
  can: { rerun: boolean; override: boolean };
}
