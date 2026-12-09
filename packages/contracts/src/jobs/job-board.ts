import { z } from 'zod';
import {
  EMPLOYMENT_TYPES,
  type EmploymentType,
  type QuestionType,
  WORK_MODES,
  type WorkMode,
} from './jobs';

// ── Public job board (FR-CAN-04, FR-CAN-05) ──

export const JOB_BOARD_SORTS = ['relevance', 'recent'] as const;
export type JobBoardSort = (typeof JOB_BOARD_SORTS)[number];

/** "Posted within" choices, in days. */
export const POSTED_WITHIN_DAYS = [1, 3, 7, 15, 30] as const;

export const JOB_BOARD_LIMITS = {
  keywordsChars: 200,
  locationChars: 100,
  pageSize: 50,
  /** Deep pages are for robots; people narrow the search. */
  maxResults: 1_000,
} as const;

/** "a,b" or repeated params, as a list of known values. */
const list = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .union([z.string(), z.array(z.string())])
    .transform((raw) =>
      (Array.isArray(raw) ? raw : [raw])
        .flatMap((v) => v.split(','))
        .map((v) => v.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(values)).max(values.length))
    .transform((v) => [...new Set(v)])
    .default([]);

/** A number from a query string; blank means "no filter". */
const optionalNumber = (max: number) =>
  z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? null : v),
    z.coerce.number().min(0).max(max).nullable(),
  );

/**
 * Job board search, as query-string parameters so every search is a shareable, crawlable URL:
 * /jobs?q=java&location=pune&exp=4&workMode=remote. Experience is the candidate's, in years.
 */
export const JobBoardQuerySchema = z
  .object({
    q: z.string().trim().max(JOB_BOARD_LIMITS.keywordsChars).catch('').default(''),
    location: z.string().trim().max(JOB_BOARD_LIMITS.locationChars).catch('').default(''),
    /** Jobs whose experience range includes this many years. */
    exp: optionalNumber(50).catch(null).default(null),
    /** Jobs that can pay at least this much, in lakh rupees a year. */
    minSalary: optionalNumber(10_000).catch(null).default(null),
    workMode: list(WORK_MODES).catch([]),
    type: list(EMPLOYMENT_TYPES).catch([]),
    posted: z
      .preprocess(
        (v) => (v === '' || v === undefined ? null : Number(v)),
        z.literal(POSTED_WITHIN_DAYS).nullable(),
      )
      .catch(null)
      .default(null),
    sort: z.enum(JOB_BOARD_SORTS).catch('relevance').default('relevance'),
    page: z.coerce.number().int().min(1).catch(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(JOB_BOARD_LIMITS.pageSize).catch(20).default(20),
  })
  .transform((q) => ({
    ...q,
    // Past the last page people can reach, show the last one rather than an error.
    page: Math.min(q.page, Math.max(1, Math.floor(JOB_BOARD_LIMITS.maxResults / q.pageSize))),
  }));
export type JobBoardQuery = z.output<typeof JobBoardQuerySchema>;
export type JobBoardQueryInput = z.input<typeof JobBoardQuerySchema>;

/** A job as the public sees it. The company is null for confidential jobs. */
export interface PublicJobListItem {
  id: string;
  slug: string;
  title: string;
  company: string | null;
  workMode: WorkMode;
  employmentType: EmploymentType;
  minExpMonths: number;
  maxExpMonths: number;
  minCtcPaise: number | null;
  maxCtcPaise: number | null;
  locations: string[];
  skills: string[];
  /** The start of the description as plain text. */
  snippet: string;
  postedAt: string;
  closesAt: string | null;
}

export interface PublicScreeningQuestion {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
}

export interface PublicJobDetail extends PublicJobListItem {
  /** Sanitised HTML. */
  description: string;
  openings: number;
  /** Shown before applying; knockout rules and expected answers stay private. */
  questions: PublicScreeningQuestion[];
  /** For structured data; the job's places with their state. */
  places: { city: string; state: string | null }[];
  updatedAt: string;
}

export interface JobBoardResult {
  items: PublicJobListItem[];
  total: number;
  page: number;
  pageSize: number;
}

/** One entry of the job-board sitemap. */
export interface JobSitemapEntry {
  slug: string;
  updatedAt: string;
}
