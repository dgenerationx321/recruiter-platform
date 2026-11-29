import { z } from 'zod';

/** Master data types (FR-ADM-05), as used in URLs: /admin/masters/:type and /masters/:type. */
export const MASTER_TYPES = [
  'skills',
  'designations',
  'industries',
  'functional-areas',
  'locations',
  'qualifications',
  'reason-codes',
] as const;
export type MasterType = (typeof MASTER_TYPES)[number];
export const MasterTypeSchema = z.enum(MASTER_TYPES);

export const MASTER_TYPE_INFO: Record<
  MasterType,
  { label: string; singular: string; description: string }
> = {
  skills: {
    label: 'Skills',
    singular: 'skill',
    description: 'Tagged on jobs and candidate profiles; drives search and matching.',
  },
  designations: {
    label: 'Designations',
    singular: 'designation',
    description: 'Job titles used on requisitions and work history.',
  },
  industries: {
    label: 'Industries',
    singular: 'industry',
    description: 'Sectors of clients and of candidates’ employers.',
  },
  'functional-areas': {
    label: 'Functional areas',
    singular: 'functional area',
    description: 'The function a role sits in, such as Engineering or Sales.',
  },
  locations: {
    label: 'Locations',
    singular: 'location',
    description: 'States and union territories, and the cities inside them.',
  },
  qualifications: {
    label: 'Qualifications',
    singular: 'qualification',
    description: 'Degrees, diplomas and professional certifications.',
  },
  'reason-codes': {
    label: 'Reason codes',
    singular: 'reason code',
    description: 'Reasons recorded with rejections, drops, QC send-backs and job closures.',
  },
};

export const LOCATION_KINDS = ['state', 'city'] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

export const REASON_CATEGORIES = [
  'client_rejection',
  'candidate_drop',
  'qc_send_back',
  'job_closure',
] as const;
export type ReasonCategory = (typeof REASON_CATEGORIES)[number];
export const REASON_CATEGORY_LABEL: Record<ReasonCategory, string> = {
  client_rejection: 'Client rejection',
  candidate_drop: 'Candidate drop',
  qc_send_back: 'QC send-back',
  job_closure: 'Job closure',
};

/**
 * URL-safe key for a master name. Symbols that carry meaning in skill names are spelled out so
 * "C++", "C#" and "C" stay distinct.
 */
export function masterSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/#/g, ' sharp ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 160);
}

/**
 * Cities carry their state ("aurangabad-bihar"), so the same city name can exist in two states.
 */
export function citySlug(city: string, state: string): string {
  return masterSlug(`${city} ${state}`);
}

/** Master ids are numeric (BIGINT) and travel as strings. */
export const MasterIdSchema = z.string().regex(/^[1-9]\d{0,18}$/, 'Invalid id');

const name = z
  .string()
  .trim()
  .min(1, 'Enter a name')
  .max(120)
  .refine((value) => masterSlug(value) !== '', 'Use at least one letter or digit');
/** Search-only spellings; stored lower case so lookups can match them exactly. */
const aliases = z
  .array(z.string().trim().min(1).max(60))
  .max(20, 'Up to 20 aliases')
  .transform((list) => [...new Set(list.map((alias) => alias.toLowerCase()))]);
const sortOrder = z.number().int().min(0).max(100_000);
const stateCode = z.string().regex(/^\d{2}$/, 'Use the 2-digit GST state code');

/**
 * One request shape for every type; type-specific fields (kind/parentId/stateCode for locations,
 * category for reason codes) are checked by the use case against the type in the URL.
 */
export const CreateMasterRequestSchema = z.object({
  name,
  aliases: aliases.default([]),
  sortOrder: sortOrder.default(0),
  kind: z.enum(LOCATION_KINDS).optional(),
  parentId: MasterIdSchema.optional(),
  stateCode: stateCode.optional(),
  category: z.enum(REASON_CATEGORIES).optional(),
});
export type CreateMasterRequest = z.output<typeof CreateMasterRequestSchema>;
export type CreateMasterInput = z.input<typeof CreateMasterRequestSchema>;

export const UpdateMasterRequestSchema = z.object({
  version: z.number().int().positive(),
  name: name.optional(),
  aliases: aliases.optional(),
  sortOrder: sortOrder.optional(),
  isActive: z.boolean().optional(),
  /** Move a city to another state. */
  parentId: MasterIdSchema.optional(),
  stateCode: stateCode.nullable().optional(),
});
export type UpdateMasterRequest = z.output<typeof UpdateMasterRequestSchema>;
export type UpdateMasterInput = z.input<typeof UpdateMasterRequestSchema>;

export const MASTER_STATUS_FILTERS = ['all', 'active', 'inactive'] as const;
export type MasterStatusFilter = (typeof MASTER_STATUS_FILTERS)[number];

export const ListMastersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(MASTER_STATUS_FILTERS).default('all'),
  kind: z.enum(LOCATION_KINDS).optional(),
  parentId: MasterIdSchema.optional(),
  category: z.enum(REASON_CATEGORIES).optional(),
  /** Offset into the ordered list (masters are ordered by sort order then name). */
  cursor: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListMastersQuery = z.output<typeof ListMastersQuerySchema>;

/** Typeahead over active rows, for pickers across the product. */
export const MasterLookupQuerySchema = z.object({
  q: z.string().trim().max(60).default(''),
  kind: z.enum(LOCATION_KINDS).optional(),
  parentId: MasterIdSchema.optional(),
  category: z.enum(REASON_CATEGORIES).optional(),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});
export type MasterLookupQuery = z.output<typeof MasterLookupQuerySchema>;

export interface MasterItem {
  id: string;
  name: string;
  slug: string;
  aliases: string[];
  isActive: boolean;
  sortOrder: number;
  /** locations only */
  kind?: LocationKind;
  parent?: { id: string; name: string } | null;
  stateCode?: string | null;
  /** reason codes only */
  category?: ReasonCategory;
  version: number;
  updatedAt: string;
}

export interface MasterOption {
  id: string;
  name: string;
  /** Disambiguation shown next to the name, e.g. the state of a city. */
  hint?: string;
}
