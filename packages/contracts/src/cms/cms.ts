import { z } from 'zod';

/** FR-ADM-11: what admins can change on the job board without a release. */
export const CMS_LIMITS = {
  banners: 5,
  popularSearches: 10,
  featuredCompanies: 12,
  pages: 30,
  pageHtmlChars: 100_000,
} as const;

export const CMS_HOME_KEY = 'cms.home';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

/** Empty, a path on our own site (`/jobs?q=nurse`) or a full https address. */
const linkSchema = z
  .string()
  .trim()
  .max(300)
  .default('')
  .refine(
    (v) => v === '' || /^\/(?!\/)[^\s]*$/.test(v) || /^https:\/\/[^\s]+$/i.test(v),
    'Use a path such as /jobs, or an https:// address',
  );

export const BANNER_TONES = ['brand', 'accent', 'neutral'] as const;
export type BannerTone = (typeof BANNER_TONES)[number];

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .nullable()
  .default(null);

export const CmsBannerSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,40}$/),
    title: text(2, 80),
    body: z.string().trim().max(200).default(''),
    ctaLabel: z.string().trim().max(30).default(''),
    ctaHref: linkSchema,
    tone: z.enum(BANNER_TONES).default('brand'),
    active: z.boolean().default(true),
    /** IST dates, inclusive; null for open-ended. */
    startsOn: dateSchema,
    endsOn: dateSchema,
  })
  .refine((b) => !b.ctaLabel || b.ctaHref, { path: ['ctaHref'], message: 'Add where it links to' })
  .refine((b) => !b.startsOn || !b.endsOn || b.startsOn <= b.endsOn, {
    path: ['endsOn'],
    message: 'Ends before it starts',
  });
export type CmsBanner = z.output<typeof CmsBannerSchema>;

export const FeaturedCompanySchema = z.object({
  name: text(2, 80),
  /** An https image; the name is shown when there is none. */
  logoUrl: z
    .string()
    .trim()
    .max(500)
    .default('')
    .refine((v) => v === '' || /^https:\/\/[^\s]+$/i.test(v), 'Use an https:// image address'),
  /** What the logo searches for on the board; the name when empty. */
  searchTerm: z.string().trim().max(80).default(''),
});
export type FeaturedCompany = z.output<typeof FeaturedCompanySchema>;

export const CmsHomeSchema = z.object({
  /** Empty strings keep the built-in wording. */
  headline: z.string().trim().max(120).default(''),
  subline: z.string().trim().max(300).default(''),
  banners: z.array(CmsBannerSchema).max(CMS_LIMITS.banners).default([]),
  popularSearches: z
    .array(text(1, 40))
    .max(CMS_LIMITS.popularSearches)
    .default(['Java', 'Sales', 'Accounts', 'Data analyst', 'Customer support', 'Nurse']),
  featuredCompanies: z.array(FeaturedCompanySchema).max(CMS_LIMITS.featuredCompanies).default([]),
});
export type CmsHome = z.output<typeof CmsHomeSchema>;
export type CmsHomeInput = z.input<typeof CmsHomeSchema>;

/** Banners to show on `today` (an IST date). */
export function liveBanners(banners: readonly CmsBanner[], today: string): CmsBanner[] {
  return banners.filter(
    (b) => b.active && (!b.startsOn || b.startsOn <= today) && (!b.endsOn || b.endsOn >= today),
  );
}

// ── Static pages ──

/** Paths the site already uses; a page may not take them. */
export const RESERVED_PAGE_SLUGS = [
  'jobs',
  'account',
  'login',
  'hire',
  'prescreen',
  'api',
  'p',
  'admin',
] as const;

export const CmsPageRequestSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lower-case letters, digits and dashes')
    .max(60)
    .refine(
      (s) => !(RESERVED_PAGE_SLUGS as readonly string[]).includes(s),
      'This address is taken',
    ),
  title: text(2, 120),
  /** HTML from the editor; the API keeps only formatting tags. */
  bodyHtml: z.string().max(CMS_LIMITS.pageHtmlChars),
  published: z.boolean().default(false),
  showInFooter: z.boolean().default(false),
});
export type CmsPageRequest = z.output<typeof CmsPageRequestSchema>;
export type CmsPageInput = z.input<typeof CmsPageRequestSchema>;

export const UpdateCmsPageSchema = CmsPageRequestSchema.extend({
  version: z.number().int().positive(),
});
export type UpdateCmsPageRequest = z.output<typeof UpdateCmsPageSchema>;

export interface CmsPageItem {
  id: string;
  slug: string;
  title: string;
  published: boolean;
  showInFooter: boolean;
  updatedAt: string;
  version: number;
}

export interface CmsPageDetail extends CmsPageItem {
  bodyHtml: string;
}

/** What the public site reads. */
export interface PublicCmsPage {
  slug: string;
  title: string;
  bodyHtml: string;
  updatedAt: string;
}

export interface PublicSiteContent {
  home: CmsHome;
  /** Banners live today. */
  banners: CmsBanner[];
  footer: { slug: string; title: string }[];
}
