import { parsePhoneNumberFromString } from 'libphonenumber-js';
import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';
import { type JobPlace, JOB_LIMITS, WORK_MODES, type WorkMode } from '../jobs/jobs';
import { MasterIdSchema } from '../masters/masters';

// ── Vocabulary ──

/** How the profile entered the database. */
export const CANDIDATE_SOURCES = ['self', 'manual', 'import'] as const;
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number];
export const CANDIDATE_SOURCE_LABEL: Record<CandidateSource, string> = {
  self: 'Signed up',
  manual: 'Added by recruiter',
  import: 'Bulk import',
};

/** FR-CAN-16. Hidden profiles stay out of database search; applications still show them. */
export const CANDIDATE_VISIBILITIES = ['public', 'recruiters', 'hidden'] as const;
export type CandidateVisibility = (typeof CANDIDATE_VISIBILITIES)[number];
export const CANDIDATE_VISIBILITY_LABEL: Record<CandidateVisibility, string> = {
  public: 'Public',
  recruiters: 'Recruiters only',
  hidden: 'Hidden',
};

/**
 * queued: waiting for the scan and parser; parsed: details extracted; failed: no text could be
 * read or the parser gave up; rejected: the file failed the virus scan.
 */
export const PARSE_STATUSES = ['queued', 'parsed', 'failed', 'rejected'] as const;
export type ParseStatus = (typeof PARSE_STATUSES)[number];

/** skipped: scanning is switched off in this environment (never in production). */
export const FILE_SCAN_STATUSES = ['pending', 'clean', 'infected', 'skipped', 'failed'] as const;
export type FileScanStatus = (typeof FILE_SCAN_STATUSES)[number];
/** Files that may be downloaded. */
export const DOWNLOADABLE_SCAN_STATUSES: readonly FileScanStatus[] = ['clean', 'skipped'];

/** FR-CAN-02: PDF, DOC or DOCX up to 5 MB. */
export const RESUME_MIME_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
} as const;
export type ResumeExtension = keyof typeof RESUME_MIME_TYPES;

export const CANDIDATE_LIMITS = {
  skills: 50,
  experiences: 30,
  educations: 10,
  preferredLocations: 10,
  resumeBytes: 5 * 1024 * 1024,
  noticeDays: 365,
  summaryChars: 2000,
  descriptionChars: 2000,
} as const;

// ── Identity: what dedupe compares (FR-REC-07) ──

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Lower-cased email, or null when it is not an address. */
export function normalizeEmail(raw: string | null | undefined): string | null {
  const email = raw?.trim().toLowerCase() ?? '';
  return EMAIL.test(email) && email.length <= 254 ? email : null;
}

/** E.164 phone number (Indian numbers may omit +91), or null when it is not a valid number. */
export function normalizePhone(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? '';
  if (!value) return null;
  const phone = parsePhoneNumberFromString(value, 'IN');
  return phone?.isValid() ? phone.number : null;
}

/**
 * The name + date-of-birth pair behind the dedupe key: word order, case and punctuation are
 * ignored, so "Sharma, Riya" and "riya sharma" match. Null without both parts. Callers hash it.
 */
export function dedupeBasis(fullName: string | null, dob: string | null): string | null {
  if (!fullName || !dob) return null;
  const words = fullName
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort();
  return words.length > 0 ? `${words.join(' ')}|${dob}` : null;
}

// ── Profile completeness ──

export interface CompletenessInput {
  fullName: string | null;
  hasContact: boolean;
  headline: string | null;
  currentTitle: string | null;
  totalExpMonths: number | null;
  experiences: number;
  educations: number;
  skills: number;
  currentCtcPaise: number | bigint | null;
  expectedCtcPaise: number | bigint | null;
  noticeDays: number | null;
  currentLocationId: unknown;
  preferredLocations: number;
  hasResume: boolean;
}

/** 0–100: how much of the profile recruiters need is filled in. */
export function profileScore(p: CompletenessInput): number {
  const parts: [boolean, number][] = [
    [Boolean(p.fullName), 10],
    [p.hasContact, 10],
    [Boolean(p.headline || p.currentTitle), 10],
    [p.experiences > 0, 15],
    [p.totalExpMonths !== null, 5],
    [p.educations > 0, 10],
    [p.skills >= 3, 15],
    [p.currentCtcPaise !== null && p.expectedCtcPaise !== null, 10],
    [p.noticeDays !== null, 5],
    [p.currentLocationId != null || p.preferredLocations > 0, 5],
    [p.hasResume, 5],
  ];
  return parts.reduce((sum, [ok, weight]) => sum + (ok ? weight : 0), 0);
}

// ── Request pieces ──

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use the format YYYY-MM');
const year = z.number().int().min(1950).max(2100);
const optionalText = (max: number) => z.string().trim().max(max).nullable();
const paise = z.number().int().min(0).max(JOB_LIMITS.maxCtcPaise);

export const ExperienceInputSchema = z
  .object({
    title: z.string().trim().min(2, 'Enter the job title').max(150),
    company: z.string().trim().min(1, 'Enter the company').max(150),
    startMonth: month.nullable().default(null),
    endMonth: month.nullable().default(null),
    isCurrent: z.boolean().default(false),
    description: optionalText(CANDIDATE_LIMITS.descriptionChars).default(null),
  })
  .superRefine((e, ctx) => {
    if (e.isCurrent && e.endMonth) {
      ctx.addIssue({
        code: 'custom',
        path: ['endMonth'],
        message: 'A current job has no end date',
      });
    }
    if (e.startMonth && e.endMonth && e.endMonth < e.startMonth) {
      ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'Ends before it starts' });
    }
  });
export type ExperienceInput = z.output<typeof ExperienceInputSchema>;

export const EducationInputSchema = z
  .object({
    qualificationId: MasterIdSchema.nullable().default(null),
    degree: z.string().trim().min(2, 'Enter the degree or course').max(150),
    institution: optionalText(200).default(null),
    specialization: optionalText(150).default(null),
    startYear: year.nullable().default(null),
    endYear: year.nullable().default(null),
    grade: optionalText(30).default(null),
  })
  .superRefine((e, ctx) => {
    if (e.startYear && e.endYear && e.endYear < e.startYear) {
      ctx.addIssue({ code: 'custom', path: ['endYear'], message: 'Ends before it starts' });
    }
  });
export type EducationInput = z.output<typeof EducationInputSchema>;

export const CandidateSkillInputSchema = z.object({
  skillId: MasterIdSchema,
  years: z.number().int().min(0).max(50).nullable().default(null),
});
export type CandidateSkillInput = z.output<typeof CandidateSkillInputSchema>;

function unique<T>(key: (item: T) => string): (list: T[]) => boolean {
  return (list) => new Set(list.map(key)).size === list.length;
}

/** Every editable profile field; sending a field replaces it, leaving it out keeps it. */
const profileFields = {
  fullName: z.string().trim().min(2, 'Enter the full name').max(150),
  dob: z.iso
    .date('Use the format YYYY-MM-DD')
    .refine((d) => d >= '1940-01-01' && d <= isoDateYearsAgo(14), 'Check the date of birth')
    .nullable(),
  headline: optionalText(200),
  currentTitle: optionalText(150),
  currentCompany: optionalText(150),
  totalExpMonths: z.number().int().min(0).max(JOB_LIMITS.maxExpMonths).nullable(),
  currentCtcPaise: paise.nullable(),
  expectedCtcPaise: paise.nullable(),
  noticeDays: z.number().int().min(0).max(CANDIDATE_LIMITS.noticeDays).nullable(),
  currentLocationId: MasterIdSchema.nullable(),
  preferredLocationIds: z
    .array(MasterIdSchema)
    .max(CANDIDATE_LIMITS.preferredLocations, `Up to ${CANDIDATE_LIMITS.preferredLocations}`)
    .refine(
      unique<string>((id) => id),
      'Each location can be added once',
    ),
  workModes: z
    .array(z.enum(WORK_MODES))
    .max(WORK_MODES.length)
    .refine(
      unique<WorkMode>((m) => m),
      'Each work mode once',
    ),
  summary: optionalText(CANDIDATE_LIMITS.summaryChars),
  skills: z
    .array(CandidateSkillInputSchema)
    .max(CANDIDATE_LIMITS.skills, `Up to ${CANDIDATE_LIMITS.skills} skills`)
    .refine(
      unique<CandidateSkillInput>((s) => s.skillId),
      'Each skill can be added once',
    ),
  experiences: z
    .array(ExperienceInputSchema)
    .max(CANDIDATE_LIMITS.experiences, `Up to ${CANDIDATE_LIMITS.experiences} jobs`),
  educations: z
    .array(EducationInputSchema)
    .max(CANDIDATE_LIMITS.educations, `Up to ${CANDIDATE_LIMITS.educations} entries`),
};

function isoDateYearsAgo(years: number): string {
  const d = new Date();
  d.setUTCFullYear(d.getUTCFullYear() - years);
  return d.toISOString().slice(0, 10);
}

const optionalProfile = z.object(profileFields).partial();

const email = z
  .string()
  .transform((v, ctx) => {
    const normalized = normalizeEmail(v);
    if (!normalized) ctx.addIssue({ code: 'custom', message: 'Enter a valid email address' });
    return normalized ?? '';
  })
  .nullable();
const phone = z
  .string()
  .transform((v, ctx) => {
    const normalized = normalizePhone(v);
    if (!normalized) ctx.addIssue({ code: 'custom', message: 'Enter a valid mobile number' });
    return normalized ?? '';
  })
  .nullable();

/** FR-CAN-03: the candidate edits their own profile. Email and phone are their login. */
export const UpdateCandidateProfileRequestSchema = optionalProfile.extend({
  version: z.number().int().positive(),
  visibility: z.enum(CANDIDATE_VISIBILITIES).optional(),
});
export type UpdateCandidateProfileRequest = z.output<typeof UpdateCandidateProfileRequestSchema>;
export type UpdateCandidateProfileInput = z.input<typeof UpdateCandidateProfileRequestSchema>;

/** FR-REC-07: a recruiter adds a candidate by hand. Email or phone is needed for dedupe. */
export const CreateCandidateRequestSchema = optionalProfile
  .extend({
    fullName: profileFields.fullName,
    email: email.optional(),
    phone: phone.optional(),
  })
  .refine((c) => Boolean(c.email || c.phone), {
    path: ['email'],
    message: 'Enter an email address or a mobile number',
  });
export type CreateCandidateRequest = z.output<typeof CreateCandidateRequestSchema>;
export type CreateCandidateInput = z.input<typeof CreateCandidateRequestSchema>;

export const UpdateCandidateRequestSchema = optionalProfile.extend({
  version: z.number().int().positive(),
  email: email.optional(),
  phone: phone.optional(),
});
export type UpdateCandidateRequest = z.output<typeof UpdateCandidateRequestSchema>;
export type UpdateCandidateInput = z.input<typeof UpdateCandidateRequestSchema>;

/** The candidate has gone through the details read from a resume. */
export const ReviewResumeRequestSchema = z.object({
  decision: z.enum(['applied', 'dismissed']),
});
export type ReviewResumeRequest = z.output<typeof ReviewResumeRequestSchema>;

export const ListCandidatesQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
export type ListCandidatesQuery = z.output<typeof ListCandidatesQuerySchema>;

// ── Resume parsing (FR-CAN-02) ──

/**
 * What the parser returns for one resume. Every field is nullable: a resume that does not
 * state something must come back as null, never a guess. Formats are checked afterwards by
 * `cleanParsedResume`, so a sloppy value is dropped rather than failing the whole parse.
 */
export const ParsedResumeSchema = z.object({
  fullName: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
  dateOfBirth: z.string().nullable().describe('YYYY-MM-DD, only if the resume states it'),
  headline: z.string().nullable().describe('One-line professional headline'),
  currentTitle: z.string().nullable(),
  currentCompany: z.string().nullable(),
  totalExperienceMonths: z.number().int().nullable(),
  currentCtcLakhs: z.number().nullable().describe('Current annual CTC in lakh rupees'),
  expectedCtcLakhs: z.number().nullable().describe('Expected annual CTC in lakh rupees'),
  noticePeriodDays: z.number().int().nullable(),
  currentCity: z.string().nullable(),
  summary: z.string().nullable(),
  skills: z.array(
    z.object({
      name: z.string(),
      years: z.number().nullable().describe('Years of experience with the skill, if stated'),
    }),
  ),
  experiences: z.array(
    z.object({
      title: z.string(),
      company: z.string(),
      startMonth: z.string().nullable().describe('YYYY-MM'),
      endMonth: z.string().nullable().describe('YYYY-MM; null if current or unknown'),
      isCurrent: z.boolean(),
      description: z.string().nullable(),
    }),
  ),
  educations: z.array(
    z.object({
      degree: z.string(),
      institution: z.string().nullable(),
      specialization: z.string().nullable(),
      startYear: z.number().int().nullable(),
      endYear: z.number().int().nullable(),
      grade: z.string().nullable(),
    }),
  ),
});
export type ParsedResume = z.infer<typeof ParsedResumeSchema>;

/** What a parse produced, stored on the document: the clean resume and master-data matches. */
export interface StoredResumeParse {
  v: 1;
  resume: ParsedResume;
  /** Skill names matched to the skills master (null: no match). */
  skillMatches: { name: string; skillId: string | null }[];
  /** currentCity matched to the locations master. */
  currentLocationId: string | null;
}

const LAKH_PAISE = 100_000 * 100;

function clip(value: string | null | undefined, max: number): string | null {
  const text = value?.replace(/\s+/g, ' ').trim() ?? '';
  return text ? text.slice(0, max) : null;
}

function cleanMonth(value: string | null): string | null {
  return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null;
}

function cleanYear(value: number | null): number | null {
  return value !== null && Number.isInteger(value) && value >= 1950 && value <= 2100 ? value : null;
}

function cleanInt(value: number | null, max: number): number | null {
  return value !== null && Number.isFinite(value) && value >= 0 && value <= max
    ? Math.round(value)
    : null;
}

/** A CTC in lakhs, rounded to rupees-per-thousand; zero, negative or absurd values are dropped. */
function cleanLakhs(value: number | null): number | null {
  if (value === null || !Number.isFinite(value) || value <= 0) return null;
  const paise = value * LAKH_PAISE;
  return paise <= JOB_LIMITS.maxCtcPaise ? Math.round(value * 100) / 100 : null;
}

/**
 * Brings a parser result within the profile's limits: trims and clips text, normalises email
 * and phone, drops malformed dates and out-of-range numbers, and de-duplicates skills.
 */
export function cleanParsedResume(raw: ParsedResume): ParsedResume {
  const dob =
    raw.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(raw.dateOfBirth) ? raw.dateOfBirth : null;
  const seen = new Set<string>();
  return {
    fullName: clip(raw.fullName, 150),
    email: normalizeEmail(raw.email),
    phone: normalizePhone(raw.phone),
    dateOfBirth: dob,
    headline: clip(raw.headline, 200),
    currentTitle: clip(raw.currentTitle, 150),
    currentCompany: clip(raw.currentCompany, 150),
    totalExperienceMonths: cleanInt(raw.totalExperienceMonths, JOB_LIMITS.maxExpMonths),
    currentCtcLakhs: cleanLakhs(raw.currentCtcLakhs),
    expectedCtcLakhs: cleanLakhs(raw.expectedCtcLakhs),
    noticePeriodDays: cleanInt(raw.noticePeriodDays, CANDIDATE_LIMITS.noticeDays),
    currentCity: clip(raw.currentCity, 120),
    summary: clip(raw.summary, CANDIDATE_LIMITS.summaryChars),
    skills: raw.skills
      .map((s) => ({ name: clip(s.name, 120) ?? '', years: cleanInt(s.years, 50) }))
      .filter((s) => {
        const key = s.name.toLowerCase();
        if (!s.name || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, CANDIDATE_LIMITS.skills),
    experiences: raw.experiences
      .map((e) => ({
        title: clip(e.title, 150) ?? '',
        company: clip(e.company, 150) ?? '',
        startMonth: cleanMonth(e.startMonth),
        endMonth: e.isCurrent ? null : cleanMonth(e.endMonth),
        isCurrent: e.isCurrent,
        description: clip(e.description, CANDIDATE_LIMITS.descriptionChars),
      }))
      .filter((e) => e.title.length >= 2 && e.company)
      .slice(0, CANDIDATE_LIMITS.experiences),
    educations: raw.educations
      .map((e) => ({
        degree: clip(e.degree, 150) ?? '',
        institution: clip(e.institution, 200),
        specialization: clip(e.specialization, 150),
        startYear: cleanYear(e.startYear),
        endYear: cleanYear(e.endYear),
        grade: clip(e.grade, 30),
      }))
      .filter((e) => e.degree.length >= 2)
      .slice(0, CANDIDATE_LIMITS.educations),
  };
}

/** Lakh rupees (as resumes state CTC) to paise. */
export function lakhsToPaise(lakhs: number | null): number | null {
  return lakhs === null ? null : Math.round(lakhs * LAKH_PAISE);
}

// ── Responses ──

export interface CandidateExperienceItem {
  id: string;
  title: string;
  company: string;
  startMonth: string | null;
  endMonth: string | null;
  isCurrent: boolean;
  description: string | null;
}

export interface CandidateEducationItem {
  id: string;
  qualification: { id: string; name: string } | null;
  degree: string;
  institution: string | null;
  specialization: string | null;
  startYear: number | null;
  endYear: number | null;
  grade: string | null;
}

export interface CandidateSkillItem {
  id: string;
  name: string;
  years: number | null;
}

export interface CandidateDocumentItem {
  id: string;
  fileName: string;
  mime: string;
  size: number;
  isPrimary: boolean;
  parseStatus: ParseStatus;
  parseError: string | null;
  parsedAt: string | null;
  /** When the candidate went through the parsed details (self uploads only). */
  reviewedAt: string | null;
  /** False until the virus scan passes. */
  downloadable: boolean;
  uploadedAt: string;
}

interface CandidateBase {
  id: string;
  fullName: string | null;
  dob: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  currentLocation: JobPlace | null;
  preferredLocations: JobPlace[];
  workModes: WorkMode[];
  summary: string | null;
  skills: CandidateSkillItem[];
  experiences: CandidateExperienceItem[];
  educations: CandidateEducationItem[];
  visibility: CandidateVisibility;
  profileScore: number;
  documents: CandidateDocumentItem[];
  lastActiveAt: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** The candidate's own profile (candidate portal). */
export interface CandidateProfile extends CandidateBase {
  email: string | null;
  phone: string | null;
}

/** A recruiter's view. Contact details are masked; revealing them is a logged action. */
export interface InternalCandidateDetail extends CandidateBase {
  source: CandidateSource;
  contact: { email: string | null; phone: string | null; canReveal: boolean };
  possibleDuplicate: { id: string; fullName: string | null } | null;
  createdBy: PersonRef | null;
  can: { edit: boolean };
}

export interface CandidateListItem {
  id: string;
  fullName: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  noticeDays: number | null;
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  currentLocation: JobPlace | null;
  skills: string[];
  profileScore: number;
  source: CandidateSource;
  /** Another profile that may be the same person (dedupe rule 2). */
  possibleDuplicateOfId: string | null;
  lastActiveAt: string | null;
  updatedAt: string;
}

export interface RevealedContact {
  email: string | null;
  phone: string | null;
}

/** Details read from a resume, offered to the candidate to confirm (FR-CAN-02). */
export interface ResumeSuggestion {
  documentId: string;
  fullName: string | null;
  dob: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  currentLocation: JobPlace | null;
  summary: string | null;
  /** Matched to the skills master; unmatched names are listed separately. */
  skills: CandidateSkillItem[];
  unmatchedSkills: string[];
  experiences: Omit<CandidateExperienceItem, 'id'>[];
  educations: Omit<CandidateEducationItem, 'id' | 'qualification'>[];
}

/** A download link valid for a few minutes. */
export interface FileDownload {
  url: string;
  expiresAt: string;
}
