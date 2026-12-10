import { z } from 'zod';
import { BillingAddressSchema, type BillingAddress } from '../organizations/organizations';

// ── Invoices, GST, credit notes and payments (FR-ADM-09, FR-CLI-13) ──

/** GST on recruitment services (SAC 998512) is 18%: CGST 9% + SGST 9% within a state, else IGST. */
export const GST_RATE_BP = 1_800;
export const SAC_RECRUITMENT = '998512';

export const INVOICE_STATUSES = ['draft', 'issued', 'partially_paid', 'paid', 'cancelled'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  draft: 'Draft',
  issued: 'Issued',
  partially_paid: 'Part paid',
  paid: 'Paid',
  cancelled: 'Cancelled',
};
export const INVOICE_KINDS = ['placement', 'retainer', 'other'] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];

export const PAYMENT_METHODS = ['bank_transfer', 'upi', 'cheque', 'online', 'other'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: 'Bank transfer',
  upi: 'UPI',
  online: 'Online (Razorpay)',
  cheque: 'Cheque',
  other: 'Other',
};

export interface GstSplit {
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
}

const sameState = (a: string | null, b: string | null) =>
  a !== null && b !== null && a.trim().toLowerCase() === b.trim().toLowerCase();

/** Tax on a taxable amount: split CGST/SGST when supplier and place of supply share a state. */
export function gstSplit(
  taxablePaise: number,
  supplierState: string | null,
  placeOfSupply: string | null,
): GstSplit {
  if (sameState(supplierState, placeOfSupply)) {
    const half = Math.round((taxablePaise * (GST_RATE_BP / 2)) / 10_000);
    return { cgstPaise: half, sgstPaise: half, igstPaise: 0 };
  }
  return {
    cgstPaise: 0,
    sgstPaise: 0,
    igstPaise: Math.round((taxablePaise * GST_RATE_BP) / 10_000),
  };
}

export interface InvoiceTotals extends GstSplit {
  subtotalPaise: number;
  totalPaise: number;
}

export function invoiceTotals(
  amountsPaise: number[],
  supplierState: string | null,
  placeOfSupply: string | null,
): InvoiceTotals {
  const subtotalPaise = amountsPaise.reduce((a, b) => a + b, 0);
  const gst = gstSplit(subtotalPaise, supplierState, placeOfSupply);
  return {
    subtotalPaise,
    ...gst,
    totalPaise: subtotalPaise + gst.cgstPaise + gst.sgstPaise + gst.igstPaise,
  };
}

/** India's financial year for a day: 2026-12-14 → "2026-27"; 2027-02-01 → "2026-27". */
export function financialYear(isoDay: string): string {
  const year = Number(isoDay.slice(0, 4));
  const start = Number(isoDay.slice(5, 7)) >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/** "INV/2026-27/0007": GST allows up to 16 characters, so prefixes are kept short. */
export function documentNumber(prefix: string, isoDay: string, seq: number): string {
  return `${prefix}/${financialYear(isoDay)}/${String(seq).padStart(4, '0')}`;
}

/** Our own details printed on every invoice, set once by finance. */
export const BillingProfileSchema = z.object({
  legalName: z.string().trim().min(2, 'Enter the registered name').max(200),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a valid GSTIN'),
  pan: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, 'Enter a valid PAN')
    .nullable()
    .default(null),
  address: BillingAddressSchema,
  invoicePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{1,4}$/, 'Up to 4 letters or digits')
    .default('INV'),
  bankDetails: z.string().trim().max(500).nullable().default(null),
});
export type BillingProfile = z.output<typeof BillingProfileSchema>;
export type BillingProfileInput = z.input<typeof BillingProfileSchema>;

const rupees = z.number().positive().max(1_00_00_00_000);
const isoDate = z.iso.date();

export const InvoiceLineSchema = z.object({
  description: z.string().trim().min(2, 'Describe the line').max(300),
  amountRupees: rupees,
});
export type InvoiceLineInput = z.input<typeof InvoiceLineSchema>;

export const DraftInvoiceRequestSchema = z.object({
  kind: z.enum(INVOICE_KINDS).default('other'),
  lines: z.array(InvoiceLineSchema).min(1, 'Add a line').max(20),
  notes: z.string().trim().max(1_000).nullable().default(null),
});
export type DraftInvoiceRequest = z.output<typeof DraftInvoiceRequestSchema>;
export type DraftInvoiceInput = z.input<typeof DraftInvoiceRequestSchema>;

export const UpdateDraftRequestSchema = DraftInvoiceRequestSchema.extend({
  version: z.number().int().positive(),
});
export type UpdateDraftRequest = z.output<typeof UpdateDraftRequestSchema>;

export const VersionRequestSchema = z.object({ version: z.number().int().positive() });

export const RecordPaymentRequestSchema = z.object({
  amountRupees: rupees,
  receivedOn: isoDate,
  method: z.enum(PAYMENT_METHODS),
  reference: z.string().trim().max(100).nullable().default(null),
});
export type RecordPaymentRequest = z.output<typeof RecordPaymentRequestSchema>;
export type RecordPaymentInput = z.input<typeof RecordPaymentRequestSchema>;

/** The credit is entered before tax; GST is reversed in the same split as the invoice. */
export const CreditNoteRequestSchema = z.object({
  amountRupees: rupees,
  reason: z.string().trim().min(3, 'Give a reason').max(300),
});
export type CreditNoteRequest = z.output<typeof CreditNoteRequestSchema>;
export type CreditNoteInput = z.input<typeof CreditNoteRequestSchema>;

export const InvoiceListQuerySchema = z.object({
  status: z.enum(INVOICE_STATUSES).optional(),
  clientOrgId: z.string().length(26).optional(),
  overdue: z.stringbool().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type InvoiceListQuery = z.output<typeof InvoiceListQuerySchema>;
/** As sent in a query string. */
export type InvoiceListParams = {
  status?: InvoiceStatus;
  clientOrgId?: string;
  overdue?: 'true';
  page?: number;
  pageSize?: number;
};

export interface InvoiceLine {
  description: string;
  sac: string;
  amountPaise: number;
}
export interface PaymentItem {
  id: string;
  amountPaise: number;
  receivedOn: string;
  method: PaymentMethod;
  reference: string | null;
}
export interface CreditNoteItem extends GstSplit {
  id: string;
  creditNo: string;
  amountPaise: number;
  totalPaise: number;
  reason: string;
  issuedOn: string;
}
export interface InvoiceSummary extends InvoiceTotals {
  id: string;
  invoiceNo: string | null;
  kind: InvoiceKind;
  status: InvoiceStatus;
  client: { id: string; name: string };
  issueDate: string | null;
  dueDate: string | null;
  paidPaise: number;
  creditedPaise: number;
  /** Still owed: total less payments and credit notes. */
  balancePaise: number;
  overdue: boolean;
  version: number;
}
export interface InvoiceDetail extends InvoiceSummary {
  lines: InvoiceLine[];
  notes: string | null;
  placeOfSupply: string | null;
  supplier: BillingProfile | null;
  buyer: { legalName: string; gstin: string | null; address: BillingAddress | null };
  payments: PaymentItem[];
  creditNotes: CreditNoteItem[];
  /** Placement invoices: who joined where. */
  placement: { candidateName: string | null; jobTitle: string; joinedOn: string } | null;
  /** The latest online payment link, if one was made. */
  paymentLink: PaymentLinkItem | null;
  /** Whether this site can take payments online (Razorpay keys set). */
  onlinePayments: boolean;
}

export const PAYMENT_LINK_STATUSES = ['created', 'paid', 'cancelled', 'expired'] as const;
export type PaymentLinkStatus = (typeof PAYMENT_LINK_STATUSES)[number];

/** A Razorpay payment link for an invoice's balance (FR-ADM-09, hld §integrations). */
export interface PaymentLinkItem {
  url: string;
  status: PaymentLinkStatus;
  amountPaise: number;
  createdAt: string;
  paidAt: string | null;
}

/** A link can be made while something is still owed on an issued invoice. */
export function canTakeOnlinePayment(status: InvoiceStatus, balancePaise: number): boolean {
  return (status === 'issued' || status === 'partially_paid') && balancePaise > 0;
}
export interface InvoicePage {
  items: InvoiceSummary[];
  total: number;
  page: number;
  pageSize: number;
}

export const AGEING_BUCKETS = ['current', 'd1_30', 'd31_60', 'd61_90', 'd90_plus'] as const;
export type AgeingBucket = (typeof AGEING_BUCKETS)[number];
export const AGEING_LABEL: Record<AgeingBucket, string> = {
  current: 'Not yet due',
  d1_30: '1–30 days late',
  d31_60: '31–60 days late',
  d61_90: '61–90 days late',
  d90_plus: 'Over 90 days late',
};

export function ageingBucket(dueDate: string, today: string): AgeingBucket {
  const late = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000,
  );
  if (late <= 0) return 'current';
  if (late <= 30) return 'd1_30';
  if (late <= 60) return 'd31_60';
  if (late <= 90) return 'd61_90';
  return 'd90_plus';
}

/** Report 15 (PRD §9): invoiced, collected, outstanding and ageing, by client. */
export interface RevenueSummary {
  invoicedPaise: number;
  collectedPaise: number;
  creditedPaise: number;
  outstandingPaise: number;
  ageing: Array<{ bucket: AgeingBucket; label: string; paise: number }>;
  byClient: Array<{ id: string; name: string; outstandingPaise: number; invoicedPaise: number }>;
}

/** ₹1,23,456.78 */
export function formatPaise(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/** Days past due when the client and finance are reminded (FR-ADM-09 payment tracking). */
export const OVERDUE_REMINDER_DAYS = [1, 7, 30] as const;

/** How many reminders an invoice this late should have had (0 to 3). */
export function overdueStage(dueDate: string, today: string): number {
  const late = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000,
  );
  return OVERDUE_REMINDER_DAYS.filter((d) => late >= d).length;
}
