import type { InvoiceStatus, InvoiceSummary } from '@recruit/contracts';

export const INVOICE_TONE: Record<
  InvoiceStatus,
  'neutral' | 'brand' | 'accent' | 'success' | 'danger'
> = {
  draft: 'neutral',
  issued: 'brand',
  partially_paid: 'accent',
  paid: 'success',
  cancelled: 'neutral',
};

const dayFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "14 Dec 2026" for an ISO day (dates are days, not instants). */
export const formatDay = (iso: string | null) =>
  iso ? dayFmt.format(new Date(`${iso}T00:00:00.000Z`)) : '—';

/** Short rupees for charts and tiles: ₹1.4L, ₹2.3Cr, ₹45,000. */
export function shortRupees(paise: number): string {
  const r = paise / 100;
  if (r >= 1_00_00_000) return `₹${(r / 1_00_00_000).toFixed(2).replace(/\.?0+$/, '')}Cr`;
  if (r >= 1_00_000) return `₹${(r / 1_00_000).toFixed(2).replace(/\.?0+$/, '')}L`;
  return `₹${Math.round(r).toLocaleString('en-IN')}`;
}

export const invoiceTitle = (i: Pick<InvoiceSummary, 'invoiceNo' | 'status'>) =>
  i.invoiceNo ?? (i.status === 'cancelled' ? 'Cancelled draft' : 'Draft invoice');
