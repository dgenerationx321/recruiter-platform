import { z } from 'zod';

/** FR-PLT-09: what a partner key may do. Keys are made by super admins, one scope at a time. */
export const API_KEY_SCOPES = ['leads:read', 'leads:write', 'jobs:read'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export const API_KEY_SCOPE_LABEL: Record<ApiKeyScope, string> = {
  'leads:read': 'Read leads (sync them into a CRM)',
  'leads:write': 'Add leads (push them from a CRM or website)',
  'jobs:read': 'Read published jobs (job boards, career sites)',
};

export const API_KEY_LIMITS = {
  keys: 20,
  /** Requests per key per minute. */
  perMinute: 120,
  maxExpiryDays: 730,
} as const;

/** `rk_<10-char prefix>_<43-char secret>`: the prefix finds the key, the secret proves it. */
export const API_KEY_PATTERN = /^rk_([A-Za-z0-9]{10})_([A-Za-z0-9_-]{43})$/;

export function parseApiKey(raw: string): { prefix: string; secret: string } | null {
  const m = API_KEY_PATTERN.exec(raw.trim());
  return m?.[1] && m[2] ? { prefix: m[1], secret: m[2] } : null;
}

const unique = <T>(values: T[]) => new Set(values).size === values.length;

export const CreateApiKeySchema = z.object({
  name: z.string().trim().min(2).max(80),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, 'Pick at least one permission').refine(unique),
  /** Null: never expires. */
  expiresInDays: z.number().int().min(1).max(API_KEY_LIMITS.maxExpiryDays).nullable().default(365),
});
export type CreateApiKeyRequest = z.output<typeof CreateApiKeySchema>;
export type CreateApiKeyInput = z.input<typeof CreateApiKeySchema>;

export interface ApiKeyItem {
  id: string;
  name: string;
  /** Shown in lists so a key can be recognised: `rk_<prefix>_…`. */
  prefix: string;
  scopes: ApiKeyScope[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

/** Returned once, when the key is made. */
export interface ApiKeyCreated {
  key: ApiKeyItem;
  secret: string;
}

// ── The partner API (/partner/v1) ──

export const PARTNER_PAGE_MAX = 200;

/** Sync-friendly paging: records changed since a time, oldest change first. */
export const PartnerListQuerySchema = z.object({
  updatedSince: z.iso.datetime({ offset: true }).optional(),
  cursor: z
    .string()
    .regex(/^[A-Za-z0-9_-]{10,120}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(PARTNER_PAGE_MAX).default(100),
});
export type PartnerListQuery = z.output<typeof PartnerListQuerySchema>;

export interface PartnerPage<T> {
  items: T[];
  /** Pass back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null;
}

export interface PartnerLead {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string | null;
  city: string | null;
  openings: number | null;
  hiringNeeds: string | null;
  source: string;
  stage: string;
  lostReason: string | null;
  clientId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerJob {
  id: string;
  title: string;
  status: string;
  /** While the job is on the board, its page is `<job board>/jobs/<slug>`; otherwise null. */
  slug: string | null;
  /** Shown only when the client allows its name on the board. */
  company: string | null;
  locations: string[];
  workMode: string;
  employmentType: string;
  minExpMonths: number;
  maxExpMonths: number;
  openings: number;
  publishedAt: string | null;
  updatedAt: string;
}
