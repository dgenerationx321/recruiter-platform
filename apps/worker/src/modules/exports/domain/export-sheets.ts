import { STAGE_DEFINITIONS, type ApplicationStage } from '@recruit/contracts';

/** One spreadsheet column: header, width in characters, and how to read the value. */
export interface Column<T> {
  header: string;
  width: number;
  value: (row: T) => string | number | Date | null;
}

export interface CandidateRow {
  fullName: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  location: string | null;
  currentCtcPaise: bigint | null;
  expectedCtcPaise: bigint | null;
  noticeDays: number | null;
  skills: string[];
  email: string | null;
  phone: string | null;
  lastActiveAt: Date | null;
  updatedAt: Date;
}

export interface PipelineRow {
  candidate: CandidateRow;
  stage: string;
  status: string;
  source: string;
  aiScore: number | null;
  appliedAt: Date;
  lastStageChangeAt: Date;
  owner: string | null;
}

export interface InvoiceRow {
  invoiceNo: string | null;
  clientName: string;
  kind: string;
  status: string;
  issueDate: Date | null;
  dueDate: Date | null;
  placeOfSupply: string | null;
  subtotalPaise: bigint;
  cgstPaise: bigint;
  sgstPaise: bigint;
  igstPaise: bigint;
  totalPaise: bigint;
  paidPaise: bigint;
  creditedPaise: bigint;
}

/** Lakh rupees a year, two decimals, as recruiters read CTC. */
export const lakhs = (paise: bigint | null): number | null =>
  paise === null ? null : Math.round(Number(paise) / 1_00_000) / 100;

/** Rupees with paise, for the accountant. */
export const rupees = (paise: bigint): number => Number(paise) / 100;

const years = (months: number | null): number | null =>
  months === null ? null : Math.round((months / 12) * 10) / 10;

const label = (value: string): string => {
  const words = value.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

function candidateColumns(includeContact: boolean): Column<CandidateRow>[] {
  return [
    { header: 'Name', width: 26, value: (c) => c.fullName },
    { header: 'Headline', width: 34, value: (c) => c.headline },
    { header: 'Current title', width: 24, value: (c) => c.currentTitle },
    { header: 'Current company', width: 24, value: (c) => c.currentCompany },
    { header: 'Experience (years)', width: 12, value: (c) => years(c.totalExpMonths) },
    { header: 'Location', width: 18, value: (c) => c.location },
    { header: 'Current CTC (LPA)', width: 12, value: (c) => lakhs(c.currentCtcPaise) },
    { header: 'Expected CTC (LPA)', width: 12, value: (c) => lakhs(c.expectedCtcPaise) },
    { header: 'Notice (days)', width: 10, value: (c) => c.noticeDays },
    { header: 'Skills', width: 40, value: (c) => c.skills.join(', ') || null },
    ...(includeContact
      ? [
          { header: 'Email', width: 30, value: (c: CandidateRow) => c.email },
          { header: 'Phone', width: 16, value: (c: CandidateRow) => c.phone },
        ]
      : []),
  ];
}

export function candidateSheet(includeContact: boolean): Column<CandidateRow>[] {
  return [
    ...candidateColumns(includeContact),
    { header: 'Last active', width: 14, value: (c) => c.lastActiveAt },
    { header: 'Profile updated', width: 14, value: (c) => c.updatedAt },
  ];
}

export function pipelineSheet(
  includeContact: boolean,
  stageNames: Partial<Record<string, string>> = {},
): Column<PipelineRow>[] {
  const stage = (key: string) =>
    stageNames[key] ?? STAGE_DEFINITIONS[key as ApplicationStage]?.name ?? label(key);
  return [
    ...candidateColumns(includeContact).map((col) => ({
      ...col,
      value: (r: PipelineRow) => col.value(r.candidate),
    })),
    { header: 'Stage', width: 18, value: (r) => stage(r.stage) },
    { header: 'Status', width: 12, value: (r) => label(r.status) },
    { header: 'Source', width: 12, value: (r) => label(r.source) },
    { header: 'AI score', width: 9, value: (r) => r.aiScore },
    { header: 'Recruiter', width: 20, value: (r) => r.owner },
    { header: 'Applied on', width: 14, value: (r) => r.appliedAt },
    { header: 'In stage since', width: 14, value: (r) => r.lastStageChangeAt },
  ];
}

export function invoiceSheet(): Column<InvoiceRow>[] {
  return [
    { header: 'Invoice no', width: 18, value: (i) => i.invoiceNo ?? 'Draft' },
    { header: 'Client', width: 28, value: (i) => i.clientName },
    { header: 'Kind', width: 12, value: (i) => label(i.kind) },
    { header: 'Status', width: 14, value: (i) => label(i.status) },
    { header: 'Issue date', width: 12, value: (i) => i.issueDate },
    { header: 'Due date', width: 12, value: (i) => i.dueDate },
    { header: 'Place of supply', width: 18, value: (i) => i.placeOfSupply },
    { header: 'Taxable value (₹)', width: 15, value: (i) => rupees(i.subtotalPaise) },
    { header: 'CGST (₹)', width: 12, value: (i) => rupees(i.cgstPaise) },
    { header: 'SGST (₹)', width: 12, value: (i) => rupees(i.sgstPaise) },
    { header: 'IGST (₹)', width: 12, value: (i) => rupees(i.igstPaise) },
    { header: 'Total (₹)', width: 15, value: (i) => rupees(i.totalPaise) },
    { header: 'Paid (₹)', width: 15, value: (i) => rupees(i.paidPaise) },
    { header: 'Credited (₹)', width: 15, value: (i) => rupees(i.creditedPaise) },
    {
      header: 'Balance (₹)',
      width: 15,
      value: (i) =>
        i.status === 'cancelled' || i.status === 'draft'
          ? 0
          : Math.max(0, rupees(i.totalPaise - i.paidPaise - i.creditedPaise)),
    },
  ];
}

/** A cell must never start a formula when opened in Excel (CSV/formula injection). */
export function safeCell(value: string | number | Date | null): string | number | Date | null {
  if (typeof value !== 'string') return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}
