import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';

// ── Screening rubric (docs/prd.md §6.2 step 1, FR-REC-10) ──
// On approval, AI turns the JD into criteria with weights; the recruiter edits and locks it.
// Scoring (phase 6b) only uses a locked rubric.

export const RUBRIC_CRITERION_KINDS = [
  'skill',
  'experience',
  'education',
  'domain',
  'other',
] as const;
export type RubricCriterionKind = (typeof RUBRIC_CRITERION_KINDS)[number];
export const RUBRIC_CRITERION_KIND_LABEL: Record<RubricCriterionKind, string> = {
  skill: 'Skill',
  experience: 'Experience',
  education: 'Education',
  domain: 'Domain',
  other: 'Other',
};

export const RUBRIC_STATUSES = ['draft', 'locked'] as const;
export type RubricStatus = (typeof RUBRIC_STATUSES)[number];

/** ai: generated from the JD and not edited since. manual: a person has edited it. */
export const RUBRIC_SOURCES = ['ai', 'manual'] as const;
export type RubricSource = (typeof RUBRIC_SOURCES)[number];

export const RUBRIC_LIMITS = {
  criteria: 12,
  labelChars: 120,
  descriptionChars: 300,
  /** 1 = nice to have … 5 = critical. */
  minWeight: 1,
  maxWeight: 5,
} as const;

export const RubricCriterionSchema = z.object({
  label: z.string().trim().min(2, 'Name the criterion').max(RUBRIC_LIMITS.labelChars),
  description: z.string().trim().max(RUBRIC_LIMITS.descriptionChars).nullable().default(null),
  kind: z.enum(RUBRIC_CRITERION_KINDS).default('other'),
  weight: z.number().int().min(RUBRIC_LIMITS.minWeight).max(RUBRIC_LIMITS.maxWeight),
  mustHave: z.boolean().default(false),
});
export type RubricCriterion = z.output<typeof RubricCriterionSchema>;
export type RubricCriterionInput = z.input<typeof RubricCriterionSchema>;

const criteriaList = z
  .array(RubricCriterionSchema)
  .min(1, 'Add at least one criterion')
  .max(RUBRIC_LIMITS.criteria, `Up to ${RUBRIC_LIMITS.criteria} criteria`)
  .refine(
    (list) => new Set(list.map((c) => c.label.toLowerCase())).size === list.length,
    'Each criterion once',
  );

/** What the model returns when it reads a JD. Validated, then cleaned with cleanRubric. */
export const GeneratedRubricSchema = z.object({ criteria: criteriaList });
export type GeneratedRubric = z.output<typeof GeneratedRubricSchema>;

/** A recruiter's edit; saving makes it a draft again until it is locked. */
export const UpdateRubricRequestSchema = z.object({
  version: z.number().int().positive(),
  criteria: criteriaList,
});
export type UpdateRubricRequest = z.output<typeof UpdateRubricRequestSchema>;
export type UpdateRubricInput = z.input<typeof UpdateRubricRequestSchema>;

export const RubricVersionRequestSchema = z.object({ version: z.number().int().positive() });
export type RubricVersionRequest = z.output<typeof RubricVersionRequestSchema>;

/**
 * Tidies a rubric: trimmed labels, duplicates (case-insensitive) dropped, capped at the limit,
 * must-haves first, then by weight.
 */
export function cleanRubric(criteria: RubricCriterion[]): RubricCriterion[] {
  const seen = new Set<string>();
  return criteria
    .map((c) => ({ ...c, label: c.label.replace(/\s+/g, ' ').trim() }))
    .filter((c) => {
      const key = c.label.toLowerCase();
      if (!c.label || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Number(b.mustHave) - Number(a.mustHave) || b.weight - a.weight)
    .slice(0, RUBRIC_LIMITS.criteria);
}

export interface JobRubric {
  jobId: string;
  status: RubricStatus;
  source: RubricSource;
  criteria: RubricCriterion[];
  /** Bumped on every change; scores record the version they used. */
  version: number;
  generatedAt: string | null;
  lockedAt: string | null;
  lockedBy: PersonRef | null;
  updatedAt: string;
  /** edit: change the criteria now. manage: lock, unlock and ask for a new draft. */
  can: { edit: boolean; manage: boolean };
}

/** No rubric yet: generation is queued when the job is published, or can be asked for. */
export interface JobRubricState {
  rubric: JobRubric | null;
  generating: boolean;
  can: { edit: boolean };
}
