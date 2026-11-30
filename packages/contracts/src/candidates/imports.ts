import { z } from 'zod';
import type { PersonRef } from '../organizations/organizations';
import { CANDIDATE_LIMITS, lakhsToPaise, normalizeEmail, normalizePhone } from './candidates';

// ── Bulk import (FR-REC-07) ──

/** resumes: a zip of PDF/DOCX/DOC resumes. spreadsheet: our Excel template, one row per person. */
export const IMPORT_KINDS = ['resumes', 'spreadsheet'] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];
export const IMPORT_KIND_LABEL: Record<ImportKind, string> = {
  resumes: 'Zip of resumes',
  spreadsheet: 'Excel sheet',
};

export const IMPORT_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/**
 * created: a new candidate. duplicate: the email or phone is already on file, nothing changed.
 * failed: the row or resume could not be used (the message says why). skipped: not a resume.
 */
export const IMPORT_ROW_OUTCOMES = ['created', 'duplicate', 'failed', 'skipped'] as const;
export type ImportRowOutcome = (typeof IMPORT_ROW_OUTCOMES)[number];

export const IMPORT_LIMITS = {
  zipBytes: 50 * 1024 * 1024,
  spreadsheetBytes: 5 * 1024 * 1024,
  /** Resumes in one zip. */
  zipEntries: 500,
  /** Data rows in one sheet. */
  rows: 5_000,
  /** Uncompressed bytes in one zip, so a small "zip bomb" cannot fill memory. */
  zipUncompressedBytes: 500 * 1024 * 1024,
} as const;

/** The Excel template's columns, in order. Headers match case-insensitively. */
export const IMPORT_COLUMNS = [
  { key: 'fullName', header: 'Full name', required: true, example: 'Riya Sharma' },
  { key: 'email', header: 'Email', required: false, example: 'riya.sharma@example.com' },
  { key: 'phone', header: 'Phone', required: false, example: '+91 98765 43210' },
  { key: 'currentTitle', header: 'Current title', required: false, example: 'Backend engineer' },
  { key: 'currentCompany', header: 'Current company', required: false, example: 'Acme Labs' },
  { key: 'totalExpYears', header: 'Experience (years)', required: false, example: 5.5 },
  { key: 'currentCtcLakhs', header: 'Current CTC (lakhs)', required: false, example: 18 },
  { key: 'expectedCtcLakhs', header: 'Expected CTC (lakhs)', required: false, example: 24 },
  { key: 'noticeDays', header: 'Notice period (days)', required: false, example: 30 },
  { key: 'currentCity', header: 'Current city', required: false, example: 'Bengaluru' },
  { key: 'skills', header: 'Skills', required: false, example: 'Java, Spring Boot, MySQL' },
  { key: 'headline', header: 'Headline', required: false, example: 'Java developer, fintech' },
] as const;
export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]['key'];

/** A spreadsheet cell as read: text, a number, or nothing. */
export type ImportCell = string | number | null;

const text = (max: number) =>
  z
    .union([z.string(), z.number()])
    .nullable()
    .transform((v) => (v === null ? null : String(v).replace(/\s+/g, ' ').trim() || null))
    .pipe(z.string().max(max, `At most ${max} characters`).nullable());

const number = (max: number, label: string) =>
  z
    .union([z.string(), z.number()])
    .nullable()
    .transform((v, ctx) => {
      if (v === null || (typeof v === 'string' && v.trim() === '')) return null;
      const n = typeof v === 'number' ? v : Number(v.replace(/,/g, '').trim());
      if (!Number.isFinite(n) || n < 0 || n > max) {
        ctx.addIssue({ code: 'custom', message: `${label} must be a number from 0 to ${max}` });
        return z.NEVER;
      }
      return n;
    });

/** One spreadsheet row, checked and normalised. Needs a name and an email or phone. */
export const ImportRowSchema = z
  .object({
    fullName: text(150).refine((v) => v !== null, 'Full name is required'),
    email: text(254).transform((v, ctx) => {
      if (v === null) return null;
      const email = normalizeEmail(v);
      if (!email) ctx.addIssue({ code: 'custom', message: 'Email is not valid' });
      return email;
    }),
    phone: text(30).transform((v, ctx) => {
      if (v === null) return null;
      const phone = normalizePhone(v);
      if (!phone) ctx.addIssue({ code: 'custom', message: 'Phone is not a valid number' });
      return phone;
    }),
    currentTitle: text(150),
    currentCompany: text(150),
    totalExpYears: number(60, 'Experience'),
    currentCtcLakhs: number(10_000, 'Current CTC'),
    expectedCtcLakhs: number(10_000, 'Expected CTC'),
    noticeDays: number(CANDIDATE_LIMITS.noticeDays, 'Notice period'),
    currentCity: text(100),
    // Split before collapsing spaces: people separate skills with new lines in a cell, too.
    skills: z
      .union([z.string(), z.number()])
      .nullable()
      .transform((v) => {
        const seen = new Set<string>();
        return String(v ?? '')
          .slice(0, 2_000)
          .split(/[,;\n|]/)
          .map((s) => s.replace(/\s+/g, ' ').trim().slice(0, 100))
          .filter((s) => {
            const key = s.toLowerCase();
            if (!s || seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .slice(0, CANDIDATE_LIMITS.skills);
      }),
    headline: text(200),
  })
  .superRefine((r, ctx) => {
    if (!r.email && !r.phone) {
      ctx.addIssue({ code: 'custom', path: ['email'], message: 'Needs an email or a phone' });
    }
  })
  .transform((r) => ({
    fullName: r.fullName ?? '',
    email: r.email,
    phone: r.phone,
    currentTitle: r.currentTitle,
    currentCompany: r.currentCompany,
    totalExpMonths: r.totalExpYears === null ? null : Math.round(r.totalExpYears * 12),
    currentCtcPaise: lakhsToPaise(r.currentCtcLakhs),
    expectedCtcPaise: lakhsToPaise(r.expectedCtcLakhs),
    noticeDays: r.noticeDays === null ? null : Math.round(r.noticeDays),
    currentCity: r.currentCity,
    skills: r.skills,
    headline: r.headline,
  }));
export type ImportRow = z.output<typeof ImportRowSchema>;

/** Maps a header row to column keys; unknown headers are ignored. */
export function importHeaderMap(headers: ImportCell[]): Map<number, ImportColumnKey> {
  const byHeader = new Map<string, ImportColumnKey>(
    IMPORT_COLUMNS.map((c) => [headerKey(c.header), c.key]),
  );
  const map = new Map<number, ImportColumnKey>();
  headers.forEach((h, i) => {
    const key = h === null ? undefined : byHeader.get(headerKey(String(h)));
    if (key && ![...map.values()].includes(key)) map.set(i, key);
  });
  return map;
}

function headerKey(header: string): string {
  return header
    .toLowerCase()
    .replace(/\*/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** The first problem with a row, worded for the import report. */
export function importRowProblem(error: z.ZodError): string {
  return error.issues.map((i) => i.message).join('; ');
}

// ── Responses ──

export interface ImportCounts {
  total: number | null;
  processed: number;
  created: number;
  duplicate: number;
  failed: number;
  skipped: number;
}

export interface ImportJobItem {
  id: string;
  kind: ImportKind;
  fileName: string;
  status: ImportStatus;
  counts: ImportCounts;
  /** Why the whole import failed (an unreadable file, for example). */
  error: string | null;
  createdBy: PersonRef | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ImportRowItem {
  rowNo: number;
  /** The resume's file name, or the row's name for a sheet. */
  label: string;
  outcome: ImportRowOutcome;
  message: string | null;
  candidate: { id: string; fullName: string | null } | null;
}

export const ListImportRowsQuerySchema = z.object({
  outcome: z.enum(IMPORT_ROW_OUTCOMES).optional(),
  /** Rows after this row number. */
  after: z.coerce.number().int().min(0).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListImportRowsQuery = z.output<typeof ListImportRowsQuerySchema>;

export const ListImportsQuerySchema = z.object({
  cursor: z.string().length(26).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListImportsQuery = z.output<typeof ListImportsQuerySchema>;
