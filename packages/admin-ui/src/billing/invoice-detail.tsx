'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  canTakeOnlinePayment,
  formatPaise,
  INVOICE_STATUS_LABEL,
  type InvoiceDetail,
  PAYMENT_METHOD_LABEL,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Copy,
  CreditCard,
  Ban,
  FileCheck2,
  Pencil,
  Printer,
  ReceiptIndianRupee,
  Undo2,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmDialog } from '../layout/confirm-dialog';
import { formatDay, INVOICE_TONE, invoiceTitle } from './format';
import { INVOICE_PRINT_CSS, InvoiceDocument } from './invoice-document';
import { CreditNoteDialog, InvoiceLinesDialog, PaymentDialog } from './invoice-dialogs';

type Open = 'edit' | 'issue' | 'cancel' | 'pay' | 'credit' | null;

/** One invoice: the printable document, payments and credit notes, and finance's actions. */
export function InvoiceDetailView({
  id,
  mode,
  backHref,
}: {
  id: string;
  mode: 'admin' | 'client';
  backHref: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const canManage = useCan('billing.invoice.manage', 'all') && mode === 'admin';
  const key = ['invoices', mode, 'detail', id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => (mode === 'admin' ? api.admin.invoices.get(id) : api.client.invoices.get(id)),
  });
  const [open, setOpen] = useState<Open>(null);
  const [busy, setBusy] = useState(false);

  if (query.isPending) return <Skeleton className="h-[32rem]" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This invoice could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const inv = query.data;
  const saved = (next: InvoiceDetail) => {
    queryClient.setQueryData(key, next);
    void queryClient.invalidateQueries({ queryKey: ['invoices', mode], exact: false });
    setOpen(null);
  };

  async function run(action: () => Promise<InvoiceDetail>, done: string) {
    setBusy(true);
    try {
      saved(await action());
      toast.success(done);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const owes = inv.status === 'issued' || inv.status === 'partially_paid';
  return (
    <div className="grid gap-6">
      <style>{INVOICE_PRINT_CSS}</style>
      <Link
        href={backHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Invoices
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{invoiceTitle(inv)}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {mode === 'admin' ? <span>{inv.client.name}</span> : null}
            <Badge tone={INVOICE_TONE[inv.status]}>{INVOICE_STATUS_LABEL[inv.status]}</Badge>
            {inv.overdue ? <Badge tone="danger">Overdue</Badge> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && inv.status === 'draft' ? (
            <>
              <Button variant="outline" onClick={() => setOpen('edit')}>
                <Pencil aria-hidden /> Edit
              </Button>
              <Button onClick={() => setOpen('issue')}>
                <FileCheck2 aria-hidden /> Issue invoice
              </Button>
            </>
          ) : null}
          {canManage && owes ? (
            <Button onClick={() => setOpen('pay')}>
              <ReceiptIndianRupee aria-hidden /> Record payment
            </Button>
          ) : null}
          {canManage && (owes || inv.status === 'paid') ? (
            <Button variant="outline" onClick={() => setOpen('credit')}>
              <Undo2 aria-hidden /> Credit note
            </Button>
          ) : null}
          {canManage &&
          (inv.status === 'draft' ||
            (inv.status === 'issued' && inv.paidPaise === 0 && inv.creditedPaise === 0)) ? (
            <Button variant="ghost" className="text-destructive" onClick={() => setOpen('cancel')}>
              <Ban aria-hidden /> Cancel
            </Button>
          ) : null}
          {inv.status !== 'draft' ? (
            <Button variant="outline" onClick={() => window.print()}>
              <Printer aria-hidden /> Print or save PDF
            </Button>
          ) : null}
        </div>
      </div>

      {inv.status === 'draft' && canManage ? (
        <Alert tone="info" title="Check before issuing">
          Issuing gives the invoice its number and fixes GST from the client&apos;s billing state.
          It cannot be edited after that; corrections go on a credit note.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <InvoiceDocument invoice={inv} />
        <div className="grid content-start gap-4">
          <OnlinePayment
            invoice={inv}
            canManage={canManage}
            busy={busy}
            onCreate={() =>
              void run(() => api.admin.invoices.paymentLink(inv.id), 'Payment link ready')
            }
          />
          <Card>
            <CardHeader>
              <CardTitle>Payments</CardTitle>
            </CardHeader>
            <CardContent>
              {inv.payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">None recorded.</p>
              ) : (
                <ul className="grid gap-2 text-sm">
                  {inv.payments.map((p) => (
                    <li key={p.id} className="flex justify-between gap-2">
                      <span>
                        {formatDay(p.receivedOn)} · {PAYMENT_METHOD_LABEL[p.method]}
                        {p.reference ? (
                          <span className="block text-muted-foreground">{p.reference}</span>
                        ) : null}
                      </span>
                      <span className="tabular-nums">{formatPaise(p.amountPaise)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Credit notes</CardTitle>
            </CardHeader>
            <CardContent>
              {inv.creditNotes.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                <ul className="grid gap-3 text-sm">
                  {inv.creditNotes.map((c) => (
                    <li key={c.id} className="grid gap-0.5">
                      <span className="flex justify-between gap-2 font-medium">
                        {c.creditNo}
                        <span className="tabular-nums">{formatPaise(c.totalPaise)}</span>
                      </span>
                      <span className="text-muted-foreground">
                        {formatDay(c.issuedOn)} · {c.reason}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {canManage && open === 'edit' ? (
        <InvoiceLinesDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          clientOrgId={inv.client.id}
          invoice={inv}
          onSaved={saved}
        />
      ) : null}
      {canManage && open === 'pay' ? (
        <PaymentDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          invoice={inv}
          onSaved={saved}
        />
      ) : null}
      {canManage && open === 'credit' ? (
        <CreditNoteDialog
          open
          onOpenChange={(o) => !o && setOpen(null)}
          invoice={inv}
          onSaved={saved}
        />
      ) : null}
      <ConfirmDialog
        open={open === 'issue'}
        onOpenChange={(o) => !o && setOpen(null)}
        title="Issue this invoice?"
        description={`It gets the next invoice number and can no longer be edited. GST is worked out from the client's billing state, so the total may differ from the draft's ${formatPaise(inv.totalPaise)}. The client sees it in their portal.`}
        confirmLabel="Issue invoice"
        loading={busy}
        onConfirm={() =>
          void run(() => api.admin.invoices.issue(inv.id, inv.version), 'Invoice issued')
        }
      />
      <ConfirmDialog
        open={open === 'cancel'}
        onOpenChange={(o) => !o && setOpen(null)}
        title="Cancel this invoice?"
        description={
          inv.invoiceNo
            ? `${inv.invoiceNo} stays on record as cancelled; its number is not reused.`
            : 'The draft is kept on record as cancelled.'
        }
        confirmLabel="Cancel invoice"
        destructive
        loading={busy}
        onConfirm={() =>
          void run(() => api.admin.invoices.cancel(inv.id, inv.version), 'Invoice cancelled')
        }
      />
    </div>
  );
}

/**
 * Online payment (Razorpay): finance makes a link for the balance and shares it; the client
 * pays from their portal. Shown only when this site takes online payments.
 */
function OnlinePayment({
  invoice: inv,
  canManage,
  busy,
  onCreate,
}: {
  invoice: InvoiceDetail;
  canManage: boolean;
  busy: boolean;
  onCreate: () => void;
}) {
  const link = inv.paymentLink;
  const owes = canTakeOnlinePayment(inv.status, inv.balancePaise);
  if (!inv.onlinePayments || (!link && !(canManage && owes))) return null;
  const live = link?.status === 'created' && owes;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pay online</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm">
        {link?.status === 'paid' ? (
          <p>
            Paid online {link.paidAt ? formatDay(link.paidAt.slice(0, 10)) : ''} ·{' '}
            {formatPaise(link.amountPaise)}
          </p>
        ) : live && link ? (
          <>
            <p className="text-muted-foreground">
              Card, UPI or net banking for {formatPaise(link.amountPaise)}, through Razorpay.
            </p>
            <Button asChild>
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                <CreditCard aria-hidden /> {canManage ? 'Open payment page' : 'Pay now'}
              </a>
            </Button>
            {canManage ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(link.url)
                    .then(() => toast.success('Link copied'))
                    .catch(() => toast.error('Copy it by hand'))
                }
              >
                <Copy aria-hidden /> Copy link for the client
              </Button>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground">
            {link ? 'The last link is no longer open.' : 'No payment link yet.'}
          </p>
        )}
        {canManage && owes && !live ? (
          <Button variant="outline" loading={busy} onClick={onCreate}>
            <CreditCard aria-hidden /> Create payment link
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
