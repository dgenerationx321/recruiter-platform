import { z } from 'zod';

// ── Resume builder (FR-CAN-11): templates, live preview, PDF export, several versions ──

export const RESUME_TEMPLATES = ['classic', 'modern', 'compact'] as const;
export type ResumeTemplate = (typeof RESUME_TEMPLATES)[number];
export const RESUME_TEMPLATE_LABEL: Record<ResumeTemplate, string> = {
  classic: 'Classic',
  modern: 'Modern',
  compact: 'Compact',
};

export const RESUME_LIMITS = {
  docs: 5,
  experiences: 12,
  bullets: 8,
  educations: 6,
  skills: 40,
  links: 4,
  text: 160,
  longText: 1_200,
} as const;

const text = (max: number = RESUME_LIMITS.text) => z.string().trim().max(max).default('');
const month = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use YYYY-MM')
  .or(z.literal(''))
  .default('');

export const ResumeContentSchema = z.object({
  fullName: text(),
  headline: text(),
  email: text(),
  phone: text(40),
  location: text(),
  links: z.array(text(200)).max(RESUME_LIMITS.links).default([]),
  summary: text(RESUME_LIMITS.longText),
  experience: z
    .array(
      z.object({
        title: text(),
        company: text(),
        location: text(),
        start: month,
        end: month,
        current: z.boolean().default(false),
        bullets: z.array(text(300)).max(RESUME_LIMITS.bullets).default([]),
      }),
    )
    .max(RESUME_LIMITS.experiences)
    .default([]),
  education: z
    .array(
      z.object({
        degree: text(),
        institution: text(),
        year: text(10),
        detail: text(),
      }),
    )
    .max(RESUME_LIMITS.educations)
    .default([]),
  skills: z.array(text(60)).max(RESUME_LIMITS.skills).default([]),
});
export type ResumeContent = z.output<typeof ResumeContentSchema>;

export const CreateResumeRequestSchema = z.object({
  name: z.string().trim().min(1).max(80).default('My resume'),
  templateKey: z.enum(RESUME_TEMPLATES).default('classic'),
  /** Start from the profile (default) or from a blank page. */
  from: z.enum(['profile', 'blank']).default('profile'),
});
export type CreateResumeRequest = z.output<typeof CreateResumeRequestSchema>;
export type CreateResumeInput = z.input<typeof CreateResumeRequestSchema>;

export const UpdateResumeRequestSchema = z.object({
  name: z.string().trim().min(1, 'Name this version').max(80),
  templateKey: z.enum(RESUME_TEMPLATES),
  content: ResumeContentSchema,
  version: z.number().int().positive(),
});
export type UpdateResumeRequest = z.output<typeof UpdateResumeRequestSchema>;
export type UpdateResumeInput = z.input<typeof UpdateResumeRequestSchema>;

export interface ResumeDoc {
  id: string;
  name: string;
  templateKey: ResumeTemplate;
  content: ResumeContent;
  updatedAt: string;
  version: number;
}

export interface ResumeDocSummary {
  id: string;
  name: string;
  templateKey: ResumeTemplate;
  updatedAt: string;
}

/** "Jan 2022", or "" for an empty month. */
export function formatResumeMonth(value: string): string {
  if (!value) return '';
  const [y, m] = value.split('-');
  const names = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${names[Number(m) - 1] ?? ''} ${y ?? ''}`.trim();
}
