import {
  type BillingProfile,
  type BillingAddress,
  type InvoiceDetail,
  type InvoiceKind,
  type InvoiceStatus,
  type InvoiceSummary,
  type PaymentMethod,
  type PaymentLinkItem,
} from '@recruit/contracts';
import type { InvoiceFull, InvoiceRow } from '../infra/invoices.repository';

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const dbDay = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const n = (v: bigint) => Number(v);

export interface InvoiceSnapshot {
  supplier: BillingProfile | null;
  buyer: { legalName: string; gstin: string | null; address: BillingAddress | null };
}

export function toSummary(r: InvoiceRow, clientName: string, today: string): InvoiceSummary {
  const total = n(r.totalPaise);
  const paid = n(r.paidPaise);
  const credited = n(r.creditedPaise);
  const status = r.status as InvoiceStatus;
  const due = r.dueDate ? isoDay(r.dueDate) : null;
  const balance =
    status === 'draft' || status === 'cancelled' ? 0 : Math.max(0, total - paid - credited);
  return {
    id: r.id,
    invoiceNo: r.invoiceNo,
    kind: r.kind as InvoiceKind,
    status,
    client: { id: r.clientOrgId, name: clientName },
    issueDate: r.issueDate ? isoDay(r.issueDate) : null,
    dueDate: due,
    subtotalPaise: n(r.subtotalPaise),
    cgstPaise: n(r.cgstPaise),
    sgstPaise: n(r.sgstPaise),
    igstPaise: n(r.igstPaise),
    totalPaise: total,
    paidPaise: paid,
    creditedPaise: credited,
    balancePaise: balance,
    overdue: balance > 0 && due !== null && due < today,
    version: r.version,
  };
}

export function toDetail(
  r: InvoiceFull,
  clientName: string,
  today: string,
  live: InvoiceSnapshot,
  online: { link: PaymentLinkItem | null; enabled: boolean } = { link: null, enabled: false },
): InvoiceDetail {
  // Issued invoices print what was true when issued; drafts show today's details.
  const snap = (r.snapshot as InvoiceSnapshot | null) ?? live;
  return {
    ...toSummary(r, clientName, today),
    lines: r.items.map((i) => ({
      description: i.description,
      sac: i.sac,
      amountPaise: n(i.amountPaise),
    })),
    notes: r.notes,
    placeOfSupply: r.placeOfSupply,
    supplier: snap.supplier,
    buyer: snap.buyer,
    payments: r.payments.map((p) => ({
      id: p.id,
      amountPaise: n(p.amountPaise),
      receivedOn: isoDay(p.receivedOn),
      method: p.method as PaymentMethod,
      reference: p.reference,
    })),
    creditNotes: r.creditNotes.map((c) => ({
      id: c.id,
      creditNo: c.creditNo,
      amountPaise: n(c.amountPaise),
      cgstPaise: n(c.cgstPaise),
      sgstPaise: n(c.sgstPaise),
      igstPaise: n(c.igstPaise),
      totalPaise: n(c.totalPaise),
      reason: c.reason,
      issuedOn: isoDay(c.issuedOn),
    })),
    placement: (r.placement as InvoiceDetail['placement']) ?? null,
    paymentLink: online.link,
    onlinePayments: online.enabled,
  };
}
