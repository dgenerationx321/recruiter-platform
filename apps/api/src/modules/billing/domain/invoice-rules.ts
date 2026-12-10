import type { InvoiceStatus } from '@recruit/contracts';

/** An invoice can still change only as a draft. */
export const isDraft = (s: InvoiceStatus) => s === 'draft';
/** Payments go against issued invoices that still owe money. */
export const canTakePayment = (s: InvoiceStatus) => s === 'issued' || s === 'partially_paid';
/** Credit notes go against issued invoices, paid or not. */
export const canCredit = (s: InvoiceStatus) =>
  s === 'issued' || s === 'partially_paid' || s === 'paid';
/** A draft, or an issued invoice nothing has been paid or credited against. */
export const canCancel = (s: InvoiceStatus, paidPaise: number, creditedPaise: number) =>
  s === 'draft' || (s === 'issued' && paidPaise === 0 && creditedPaise === 0);

/** After money comes in or is credited: settled once nothing is owed. */
export function settledStatus(
  totalPaise: number,
  paidPaise: number,
  creditedPaise: number,
): InvoiceStatus {
  if (paidPaise + creditedPaise >= totalPaise) return 'paid';
  return paidPaise > 0 ? 'partially_paid' : 'issued';
}
