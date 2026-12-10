import { z } from 'zod';
import { WORK_MODES, type WorkMode } from './jobs';

// ── AI job-description drafts (FR-CLI-04) ──

export const JD_SENIORITIES = ['junior', 'mid', 'senior', 'lead'] as const;
export type JdSeniority = (typeof JD_SENIORITIES)[number];

/** A few facts about the role; the generator writes the JD from them. */
export const JdDraftRequestSchema = z
  .object({
    title: z.string().trim().min(3, 'Name the role').max(120),
    seniority: z.enum(JD_SENIORITIES).nullable().default(null),
    minExpYears: z.number().int().min(0).max(40).nullable().default(null),
    maxExpYears: z.number().int().min(0).max(45).nullable().default(null),
    skills: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
    location: z.string().trim().max(120).nullable().default(null),
    workMode: z.enum(WORK_MODES).nullable().default(null),
    /** Anything else: team, product, must-haves in the recruiter's own words. */
    notes: z
      .string()
      .trim()
      .max(1_000)
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .default(null),
  })
  .refine(
    (v) => v.minExpYears === null || v.maxExpYears === null || v.minExpYears <= v.maxExpYears,
    { path: ['maxExpYears'], message: 'Maximum is below the minimum' },
  );
export type JdDraftRequest = z.output<typeof JdDraftRequestSchema>;
export type JdDraftInput = z.input<typeof JdDraftRequestSchema>;

/** What the model must return; validated before anyone sees it. */
export const GeneratedJdSchema = z.object({
  summary: z.string().min(40).max(1_200),
  responsibilities: z.array(z.string().min(5).max(300)).min(3).max(10),
  mustHave: z.array(z.string().min(2).max(200)).min(2).max(10),
  niceToHave: z.array(z.string().min(2).max(200)).max(8),
  /** Skill names to tag the job with, must-haves first. */
  skills: z
    .array(z.object({ name: z.string().min(1).max(60), mustHave: z.boolean() }))
    .max(15),
});
export type GeneratedJd = z.output<typeof GeneratedJdSchema>;

export const JD_DRAFT_STATUSES = ['pending', 'ready', 'failed'] as const;
export type JdDraftStatus = (typeof JD_DRAFT_STATUSES)[number];

export interface JdDraft {
  id: string;
  status: JdDraftStatus;
  input: JdDraftRequest;
  /** ai: written by the model; rules: the built-in template (no AI configured, or AI failed). */
  mode: 'ai' | 'rules' | null;
  output: (GeneratedJd & { html: string }) | null;
  createdAt: string;
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The JD as the job form's rich text: the allow-listed tags only (p, h3, ul, li). */
export function jdHtml(jd: GeneratedJd): string {
  const list = (items: string[]) => `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  return [
    `<p>${esc(jd.summary)}</p>`,
    '<h3>What you will do</h3>',
    list(jd.responsibilities),
    '<h3>What you bring</h3>',
    list(jd.mustHave),
    ...(jd.niceToHave.length > 0 ? ['<h3>Nice to have</h3>', list(jd.niceToHave)] : []),
  ].join('');
}

export const WORK_MODE_PHRASE: Record<WorkMode, string> = {
  onsite: 'on site',
  hybrid: 'hybrid',
  remote: 'remote',
};
