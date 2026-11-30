import { z } from 'zod';
import { WORK_MODES } from '../jobs/jobs';
import { MasterIdSchema } from '../masters/masters';
import type { CandidateListItem } from './candidates';

/** How far back "last active" filters can look, in days. */
export const ACTIVE_WITHIN_DAYS = [7, 30, 90, 180, 365] as const;

export const CANDIDATE_SEARCH_SORTS = ['relevance', 'recent', 'experience'] as const;
export type CandidateSearchSort = (typeof CANDIDATE_SEARCH_SORTS)[number];

export const CANDIDATE_SEARCH_LIMITS = {
  keywordsChars: 500,
  skills: 20,
  locations: 20,
  pageSize: 50,
  /** Elasticsearch pages no deeper than 10,000 results; narrow the filters instead. */
  maxResults: 10_000,
} as const;

const unique = <T>(values: T[]) => new Set(values).size === values.length;

const range = (max: number) => z.number().min(0).max(max).nullable().default(null);

/**
 * FR-REC-05: candidate database search. Keywords accept AND, OR, NOT, "quoted phrases" and
 * brackets; everything else narrows the results. Ranges are inclusive. Experience is in years
 * and CTC in lakh rupees, as recruiters say them.
 */
export const SearchCandidatesRequestSchema = z
  .object({
    keywords: z.string().trim().max(CANDIDATE_SEARCH_LIMITS.keywordsChars).default(''),
    skillIds: z
      .array(MasterIdSchema)
      .max(CANDIDATE_SEARCH_LIMITS.skills)
      .refine(unique, 'Each skill can be picked once')
      .default([]),
    /** all: every picked skill; any: at least one. */
    skillMatch: z.enum(['all', 'any']).default('all'),
    minExpYears: range(60),
    maxExpYears: range(60),
    minCurrentCtcLakhs: range(10_000),
    maxCurrentCtcLakhs: range(10_000),
    maxExpectedCtcLakhs: range(10_000),
    maxNoticeDays: z.number().int().min(0).max(365).nullable().default(null),
    /** Current or preferred location, or anywhere in a picked state. */
    locationIds: z
      .array(MasterIdSchema)
      .max(CANDIDATE_SEARCH_LIMITS.locations)
      .refine(unique, 'Each location can be picked once')
      .default([]),
    workModes: z.array(z.enum(WORK_MODES)).refine(unique).default([]),
    activeWithinDays: z.literal(ACTIVE_WITHIN_DAYS).nullable().default(null),
    sort: z.enum(CANDIDATE_SEARCH_SORTS).default('relevance'),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(CANDIDATE_SEARCH_LIMITS.pageSize).default(20),
  })
  .superRefine((r, ctx) => {
    const pairs = [
      ['minExpYears', 'maxExpYears'],
      ['minCurrentCtcLakhs', 'maxCurrentCtcLakhs'],
    ] as const;
    for (const [min, max] of pairs) {
      const lo = r[min];
      const hi = r[max];
      if (lo !== null && hi !== null && lo > hi) {
        ctx.addIssue({ code: 'custom', path: [max], message: 'Must be at least the minimum' });
      }
    }
    if (r.page * r.pageSize > CANDIDATE_SEARCH_LIMITS.maxResults) {
      ctx.addIssue({
        code: 'custom',
        path: ['page'],
        message: 'Only the first 10,000 results can be paged; narrow the search',
      });
    }
  });
export type SearchCandidatesRequest = z.output<typeof SearchCandidatesRequestSchema>;
export type SearchCandidatesInput = z.input<typeof SearchCandidatesRequestSchema>;

export interface CandidateSearchHit extends CandidateListItem {
  /** Short extracts around the keywords, with matches wrapped in <mark>. */
  highlights: string[];
}

export interface CandidateSearchResult {
  items: CandidateSearchHit[];
  /** Exact up to 10,000; `totalIsLowerBound` when there are more. */
  total: number;
  totalIsLowerBound: boolean;
  page: number;
  pageSize: number;
}
