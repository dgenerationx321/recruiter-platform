'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  CreditNoteRequestSchema,
  DraftInvoiceRequestSchema,
  formatPaise,
  gstSplit,
  INVOICE_KINDS,
  type InvoiceDetail,
  type InvoiceKind,
  istToday,
  PAYMENT_METHOD_LABEL,
  PAYMENT_METHODS,
  type PaymentMethod,
  RecordPaymentRequestSchema,
} from '@recruit/contracts';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Textarea,
  toast,
} from '@recruit/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';

const KIND_LABEL: Record<InvoiceKind, string> = {
  placement: 'Placement fee',
  retainer: 'Retainer',
  other: 'Other services',
};

type Issues = Record<string, string>;
const issuesOf = (issues: Array<{ path: PropertyKey[]; message: string }>): Issues =>
  Object.fromEntries(issues.map((i) => [i.path.map(String).join('.'), i.message]));

/** A new draft for a client, or a change to a draft's lines. */
export function InvoiceLinesDialog({
  open,
  onOpenChange,
  clientOrgId,
  invoice,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientOrgId: string;
  invoice?: InvoiceDetail;
  onSaved: (invoice: InvoiceDetail) => void;
}) {
  const api = useApiClient();
  const id = useId();
  const [kind, setKind] = useState<InvoiceKind>(invoice?.kind ?? 'other');
  const [lines, setLines] = useState(
    invoice?.lines.map((l) => ({
      description: l.description,
      amount: String(l.amountPaise / 100),
    })) ?? [{ description: '', amount: '' }],
  );
  const [notes, setNotes] = useState(invoice?.notes ?? '');
  const [issues, setIssues] = useState<Issues>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = DraftInvoiceRequestSchema.safeParse({
      kind,
      lines: lines.map((l) => ({
        description: l.description,
        amountRupees: Number(l.amount) || 0,
      })),
      notes: notes.trim() || null,
    });
    if (!parsed.success) {
      setIssues(issuesOf(parsed.error.issues));
      return;
    }
    setIssues({});
    setBusy(true);
    try {
      const saved = invoice
        ? await api.admin.invoices.update(invoice.id, { ...parsed.data, version: invoice.version })
        : await api.admin.invoices.create(clientOrgId, parsed.data);
      toast.success(invoice ? 'Draft saved' : 'Draft invoice created');
      onSaved(saved);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const subtotal = lines.reduce((n, l) => n + Math.round((Number(l.amount) || 0) * 100), 0);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader
          title={invoice ? 'Edit draft' : 'New invoice'}
          description="Amounts are before GST. Tax is worked out from the place of supply when you issue it."
        />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-kind`}>Type</FieldLabel>
            <Select
              id={`${id}-kind`}
              value={kind}
              onChange={(e) => setKind(e.target.value as InvoiceKind)}
            >
              {INVOICE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-sm font-medium">Lines</legend>
            {lines.map((l, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-start">
                <Field>
                  <FieldLabel htmlFor={`${id}-d${i}`} className="sr-only">
                    Line {i + 1} description
                  </FieldLabel>
                  <Input
                    id={`${id}-d${i}`}
                    placeholder="Description"
                    value={l.description}
                    onChange={(e) =>
                      setLines((cur) =>
                        cur.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)),
                      )
                    }
                  />
                  <FieldError>{issues[`lines.${i}.description`]}</FieldError>
                </Field>
                <Field>
                  <FieldLabel htmlFor={`${id}-a${i}`} className="sr-only">
                    Line {i + 1} amount in rupees
                  </FieldLabel>
                  <Input
                    id={`${id}-a${i}`}
                    inputMode="decimal"
                    placeholder="Amount (₹)"
                    value={l.amount}
                    onChange={(e) =>
                      setLines((cur) =>
                        cur.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)),
                      )
                    }
                  />
                  <FieldError>{issues[`lines.${i}.amountRupees`]}</FieldError>
                </Field>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove line ${i + 1}`}
                  disabled={lines.length === 1}
                  onClick={() => setLines((cur) => cur.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="justify-self-start"
              disabled={lines.length >= 20}
              onClick={() => setLines((cur) => [...cur, { description: '', amount: '' }])}
            >
              <Plus aria-hidden /> Add a line
            </Button>
            <p className="text-sm text-muted-foreground">
              Taxable value{' '}
              <span className="font-medium tabular-nums text-foreground">
                {formatPaise(subtotal)}
              </span>
            </p>
          </fieldset>
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>Notes on the invoice (optional)</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PaymentDialog({
  open,
  onOpenChange,
  invoice,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: InvoiceDetail;
  onSaved: (invoice: InvoiceDetail) => void;
}) {
  const api = useApiClient();
  const id = useId();
  const [amount, setAmount] = useState(String(invoice.balancePaise / 100));
  const [receivedOn, setReceivedOn] = useState(istToday());
  const [method, setMethod] = useState<PaymentMethod>('bank_transfer');
  const [reference, setReference] = useState('');
  const [issues, setIssues] = useState<Issues>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = RecordPaymentRequestSchema.safeParse({
      amountRupees: Number(amount) || 0,
      receivedOn,
      method,
      reference: reference.trim() || null,
    });
    if (!parsed.success) {
      setIssues(issuesOf(parsed.error.issues));
      return;
    }
    setIssues({});
    setBusy(true);
    try {
      onSaved(await api.admin.invoices.pay(invoice.id, parsed.data));
      toast.success('Payment recorded');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Record a payment"
          description={`${formatPaise(invoice.balancePaise)} is still due.`}
        />
        <DialogBody className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${id}-amt`}>Amount received (₹)</FieldLabel>
            <Input
              id={`${id}-amt`}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <FieldError>{issues.amountRupees}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-on`}>Received on</FieldLabel>
            <Input
              id={`${id}-on`}
              type="date"
              max={istToday()}
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
            />
            <FieldError>{issues.receivedOn}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-m`}>Method</FieldLabel>
            <Select
              id={`${id}-m`}
              value={method}
              onChange={(e) => setMethod(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-ref`}>Reference (optional)</FieldLabel>
            <Input
              id={`${id}-ref`}
              placeholder="UTR or cheque number"
              maxLength={100}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Record payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CreditNoteDialog({
  open,
  onOpenChange,
  invoice,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: InvoiceDetail;
  onSaved: (invoice: InvoiceDetail) => void;
}) {
  const api = useApiClient();
  const id = useId();
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [issues, setIssues] = useState<Issues>({});
  const [busy, setBusy] = useState(false);
  const taxable = Math.round((Number(amount) || 0) * 100);
  const gst = gstSplit(taxable, invoice.supplier?.address.state ?? null, invoice.placeOfSupply);
  const withTax = taxable + gst.cgstPaise + gst.sgstPaise + gst.igstPaise;

  async function save() {
    const parsed = CreditNoteRequestSchema.safeParse({ amountRupees: Number(amount) || 0, reason });
    if (!parsed.success) {
      setIssues(issuesOf(parsed.error.issues));
      return;
    }
    setIssues({});
    setBusy(true);
    try {
      onSaved(await api.admin.invoices.credit(invoice.id, parsed.data));
      toast.success('Credit note issued');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Issue a credit note"
          description="Reduces what the client owes, with the GST reversed in the same split as the invoice."
        />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-amt`}>Amount before GST (₹)</FieldLabel>
            <Input
              id={`${id}-amt`}
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <FieldDescription>
              With GST: <span className="tabular-nums">{formatPaise(withTax)}</span>
            </FieldDescription>
            <FieldError>{issues.amountRupees}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-why`}>Reason</FieldLabel>
            <Input
              id={`${id}-why`}
              placeholder="e.g. Candidate left within the guarantee"
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <FieldError>{issues.reason}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Issue credit note
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
