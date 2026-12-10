# ADR 0029: Invoices, GST, credit notes and payments (Phase 16b)

- Status: accepted
- Date: 2026-12-14
- Requirements: FR-ADM-09 (invoicing), FR-CLI-13 (client invoices), PRD §9 report 15 (revenue)

## Decisions

- **Drafted on joining.** Recording a joining drafts the placement invoice in the same
  transaction. It uses the contract in force on the joining day: percent of offered CTC or a
  fixed fee. The line names the candidate, the role and the fee basis. With no contract, or a
  retainer, nothing is drafted; finance raises those by hand. The billing module exposes
  `InvoiceDrafts` (reads first, then writes in the caller's transaction), so applications never
  touch invoice tables.
- **Issuing makes it a tax invoice.** It needs our billing profile (legal name, GSTIN, address,
  prefix; a platform setting) and the client's billing address. Then it:
  - fixes GST at 18% on SAC 998512: CGST 9% + SGST 9% when our state and the place of supply
    (the client's billing state) match, IGST 18% otherwise;
  - takes a gap-free number per series and Indian financial year (`INV/2026-27/0001`) from
    `document_sequences`, incremented under a row lock inside the transaction;
  - sets the due date from the contract's payment terms (30 days without one);
  - snapshots supplier and buyer, so later edits to either do not change an issued invoice.
- **Money after issue.**
  - Payments and credit notes lock the invoice row (`SELECT … FOR UPDATE`) and may not take it
    below zero.
  - A credit note reverses part of the fee with its GST in the invoice's own split, numbered
    `CN/<FY>/nnnn`.
  - Paid plus credited covering the total makes it paid; anything less is part paid.
  - Cancelling is allowed for drafts, and for issued invoices nothing was paid or credited
    against; after that, a credit note is the only way.
- **Who sees what.**
  - Finance (`billing.invoice.*`, all scope) works on `/admin/invoices`.
  - Clients read their own non-draft invoices on `/client/invoices`.
  - A revenue summary gives invoiced, collected, credited, outstanding, ageing by days late,
    and by client.
- **Printing.** Invoices print from the browser, as the resume builder does; no server PDF yet.

- **UI (Phase 16c).**
  - Finance gets **Invoices** in the admin area:
    - a revenue summary: tiles plus two bar lists (ageing, by client), money shown short
      (₹1.4L) with the exact figure on hover;
    - filters by status and overdue;
    - a detail page with the printable tax invoice and the actions its status allows
      (edit, issue, record payment, credit note, cancel);
    - a **Our billing details** form.
  - A client's page lists its latest invoices and can raise one by hand.
  - The client portal has **Invoices** (read and print only).
  - The bar charts moved into `@recruit/ui` so admin screens can use them without a package
    cycle.

- **Overdue reminders (Phase 20b).**
  - The worker's reminder sweep checks issued and part-paid invoices once they are 1, 7 and
    30 days past due:
    - the client's admins get an email and an in-app notice linking to the invoice;
    - finance gets an in-app notice.
  - `invoices.reminder_stage` is moved forward conditionally before sending, so each stage
    goes out once however many workers sweep. An invoice found late at day 10 sends one
    reminder for stage 2, not two.

## Not yet

- E-invoicing (IRN) once turnover crosses the threshold; Razorpay payment links; credit notes raised automatically on replacement exits.
