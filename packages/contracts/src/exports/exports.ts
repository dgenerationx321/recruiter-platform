import { z } from 'zod';
import { INVOICE_STATUSES } from '../billing/invoices';
import { UlidSchema } from '../ids/ulid';

/** FR-PLT-07: lists people can take away as a spreadsheet, built in the background. */
export const EXPORT_KINDS = ['candidates', 'pipeline', 'invoices'] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

export const EXPORT_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

export const EXPORT_LIMITS = {
  /** Most rows in one file; narrow the filters for more. */
  maxRows: 5_000,
  /** Days a finished file can be downloaded. */
  ttlDays: 7,
  /** How many of your own exports the list shows. */
  recent: 20,
} as const;

export const EXPORT_KIND_LABEL: Record<ExportKind, string> = {
  candidates: 'Candidates',
  pipeline: 'Pipeline',
  invoices: 'Invoices',
};

/** What the worker needs to build the file; stored with the job. */
export type ExportParams =
  | { kind: 'candidates'; candidateIds: string[]; includeContact: boolean }
  | { kind: 'pipeline'; jobId: string; includeContact: boolean }
  | {
      kind: 'invoices';
      status: (typeof INVOICE_STATUSES)[number] | null;
      clientOrgId: string | null;
    };

export const ExportInvoicesRequestSchema = z.object({
  status: z.enum(INVOICE_STATUSES).nullable().default(null),
  clientOrgId: UlidSchema.nullable().default(null),
});
export type ExportInvoicesRequest = z.output<typeof ExportInvoicesRequestSchema>;

export interface ExportJobItem {
  id: string;
  kind: ExportKind;
  /** e.g. "Pipeline: Backend Engineer". */
  label: string;
  status: ExportStatus;
  totalRows: number | null;
  processedRows: number;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
  /** A finished file can be downloaded until then. */
  expiresAt: string | null;
  downloadable: boolean;
}

/** 0–100 for a progress bar; null while the size is unknown. */
export function exportProgress(
  job: Pick<ExportJobItem, 'status' | 'totalRows' | 'processedRows'>,
): number | null {
  if (job.status === 'completed') return 100;
  if (job.totalRows === null || job.totalRows === 0) return null;
  return Math.min(99, Math.floor((job.processedRows / job.totalRows) * 100));
}

/** A file name people recognise: `pipeline-backend-engineer-2026-12-10.xlsx`. */
export function exportFileName(label: string, day: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'export'}-${day}.xlsx`;
}
