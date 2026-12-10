# ADR 0043: Online invoice payments with Razorpay payment links (Phase 28)

- Status: accepted
- Requirements: docs/hld.md integrations ("Payments: Razorpay, invoices, payment links"); FR-ADM-09, FR-CLI-13

## Decision

- **Making a link.** Finance makes a **payment link** for an issued invoice's balance from the invoice page (`billing.invoice.manage`, all scope).
  - The call creates a Razorpay Payment Link: INR, no partial payments, the invoice number as reference, expiring 30 days after the due date.
  - One live link per invoice: making a new one cancels the old at Razorpay and locally.
  - Links are stored in `payment_links`, and creating one is audited.
- **Paying.** The client portal's invoice shows **Pay now** while the link is open. Finance can copy the link to send it.
- **Webhook.** `POST /public/webhooks/razorpay` is accepted only with a valid `X-Razorpay-Signature`: an HMAC-SHA256 of the **raw** body with the webhook secret, compared in constant time.
  - The API now keeps the raw body for this (`rawBody: true`).
  - `payment_link.paid` records an `online` payment through `InvoicesUseCase.recordOnlinePayment`. That method:
    - locks the invoice row;
    - records the payment once per Razorpay payment id, so repeated deliveries are ignored;
    - never records more than is owed;
    - updates the status and raises `payment.recorded`, so accounting webhooks fire;
    - audits the payment as a system action.
  - `payment_link.cancelled` and `payment_link.expired` update the link. Unknown links and events are acknowledged and ignored.
- **Off by default.** Unless `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are all set, the online payment card is hidden and making a link answers 409.

## Later

- Reconciling payments made outside links (bank transfers through virtual accounts).
- Refunds against credit notes.
- Payment receipts by email.
