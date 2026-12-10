import { formatPaise, type InvoiceDetail } from '@recruit/contracts';
import { formatDay } from './format';

/** Print only the invoice (the browser's "Save as PDF"). */
export const INVOICE_PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #invoice-print, #invoice-print * { visibility: visible !important; }
  #invoice-print { position: absolute; inset: 0 auto auto 0; width: 100%; box-shadow: none; border: 0; }
}`;

function Address({ lines }: { lines: Array<string | null | undefined> }) {
  return (
    <>
      {lines.filter(Boolean).map((l) => (
        <span key={l} className="block">
          {l}
        </span>
      ))}
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div
      className={
        strong ? 'flex justify-between border-t pt-2 font-semibold' : 'flex justify-between'
      }
    >
      <dt>{label}</dt>
      <dd className="tabular-nums">{formatPaise(value)}</dd>
    </div>
  );
}

/**
 * The tax invoice as it prints: supplier and buyer with GSTINs, place of supply, SAC lines and
 * the GST split. Black on white so it prints and photocopies cleanly.
 */
export function InvoiceDocument({ invoice }: { invoice: InvoiceDetail }) {
  const s = invoice.supplier;
  const b = invoice.buyer;
  const intra = invoice.cgstPaise > 0 || invoice.sgstPaise > 0;
  return (
    <article
      id="invoice-print"
      aria-label="Invoice"
      className="grid gap-6 rounded-2xl border bg-white p-6 text-sm text-neutral-900 shadow-sm sm:p-8"
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-0.5">
          <p className="text-base font-semibold">{s?.legalName ?? 'Billing details not set'}</p>
          {s ? (
            <p className="text-neutral-600">
              <Address
                lines={[
                  s.address.line1,
                  s.address.line2,
                  `${s.address.city}, ${s.address.state} ${s.address.pincode}`,
                  `GSTIN ${s.gstin}`,
                  s.pan ? `PAN ${s.pan}` : null,
                ]}
              />
            </p>
          ) : null}
        </div>
        <div className="grid gap-0.5 text-right">
          <p className="text-lg font-semibold tracking-tight">Tax invoice</p>
          <p className="font-medium">{invoice.invoiceNo ?? 'Draft, not yet numbered'}</p>
          <p className="text-neutral-600">Date: {formatDay(invoice.issueDate)}</p>
          <p className="text-neutral-600">Due: {formatDay(invoice.dueDate)}</p>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <div>
          <h2 className="mb-1 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
            Billed to
          </h2>
          <p className="font-medium">{b.legalName}</p>
          <p className="text-neutral-600">
            <Address
              lines={[
                b.address?.line1,
                b.address?.line2,
                b.address
                  ? `${b.address.city}, ${b.address.state} ${b.address.pincode}`
                  : 'No billing address',
                b.gstin ? `GSTIN ${b.gstin}` : 'Unregistered',
              ]}
            />
          </p>
        </div>
        <div className="sm:text-right">
          <h2 className="mb-1 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
            Place of supply
          </h2>
          <p>{invoice.placeOfSupply ?? '—'}</p>
          {invoice.placement ? (
            <p className="mt-2 text-neutral-600">
              Placement: {invoice.placement.candidateName ?? 'Candidate'},{' '}
              {invoice.placement.jobTitle}
              <br />
              Joined {formatDay(invoice.placement.joinedOn)}
            </p>
          ) : null}
        </div>
      </section>

      <table className="w-full text-left">
        <caption className="sr-only">Invoice lines</caption>
        <thead>
          <tr className="border-b text-xs text-neutral-500 uppercase">
            <th scope="col" className="py-2 font-semibold">
              Description
            </th>
            <th scope="col" className="py-2 font-semibold">
              SAC
            </th>
            <th scope="col" className="py-2 text-right font-semibold">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((l, i) => (
            <tr key={i} className="border-b align-top">
              <td className="py-2 pr-4">{l.description}</td>
              <td className="py-2 pr-4 tabular-nums">{l.sac}</td>
              <td className="py-2 text-right tabular-nums">{formatPaise(l.amountPaise)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="ml-auto grid w-full max-w-xs gap-1">
        <Row label="Taxable value" value={invoice.subtotalPaise} />
        {intra ? (
          <>
            <Row label="CGST 9%" value={invoice.cgstPaise} />
            <Row label="SGST 9%" value={invoice.sgstPaise} />
          </>
        ) : (
          <Row label="IGST 18%" value={invoice.igstPaise} />
        )}
        <Row label="Total" value={invoice.totalPaise} strong />
        {invoice.creditedPaise > 0 ? (
          <Row label="Credit notes" value={-invoice.creditedPaise} />
        ) : null}
        {invoice.paidPaise > 0 ? <Row label="Paid" value={-invoice.paidPaise} /> : null}
        {invoice.status !== 'draft' && invoice.status !== 'cancelled' ? (
          <Row label="Balance due" value={invoice.balancePaise} strong />
        ) : null}
      </dl>

      {invoice.notes || s?.bankDetails ? (
        <footer className="grid gap-2 border-t pt-4 text-neutral-600">
          {invoice.notes ? <p>{invoice.notes}</p> : null}
          {s?.bankDetails ? (
            <p className="whitespace-pre-line">
              <span className="font-medium text-neutral-900">Pay to: </span>
              {s.bankDetails}
            </p>
          ) : null}
        </footer>
      ) : null}
    </article>
  );
}
