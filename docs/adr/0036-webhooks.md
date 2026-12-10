# ADR 0036: Outgoing webhooks for CRM sync and partners (Phase 22a)

- Status: accepted
- Requirements: FR-BD-03 (optional CRM sync via webhooks), FR-PLT-09 (webhooks for partners)

## Decision

- **Events are a public contract** (`WEBHOOK_EVENTS`):
  - leads: created, updated, converted;
  - recruitment: job published, application created or moved, submission created or decided, offer made, joining recorded;
  - billing: invoice issued, payment recorded.

  New domain events `lead.*`, `invoice.issued` and `payment.recorded` go through the outbox like the rest.

- **Endpoints** are managed by super admins (`settings.setting.manage`, all) on Admin › Integrations.
  - Each picks its events and gets its own signing secret (`whsec_…`). The secret is shown once, encrypted at rest, and can be rotated.
  - Every change is audited.
- **Delivery.**
  - A `webhooks` queue receives the routed events. The worker builds one delivery per subscribed endpoint (unique per endpoint and outbox event, so reruns never send twice) and sends it at once.
  - Each POST carries `Recruit-Event`, `Recruit-Delivery` and `Recruit-Signature: t=<unix>,v1=<HMAC-SHA256 of "t.body">`.
  - The body is `{ id, type, createdAt, data }`. The `id` stays the same on retries.
- **Retries.**
  - A failure is retried after 1 min, 5 min, 30 min, 2 h and 12 h, then marked failed.
  - A sweep claims due deliveries with a lease, so several workers never send the same try.
  - Admins see the last 50 deliveries per endpoint, send a test ping, and send a failed delivery again.
- **What leaves.**
  - Data is read when the event is handled.
  - Lead contact details are included, since syncing them is the point of a CRM.
  - Candidate contact details never are; candidates appear by name and id only.
- **SSRF.**
  - Production accepts only https addresses.
  - The worker resolves the host and refuses loopback, private, link-local (cloud metadata), CGNAT and reserved addresses, unless `WEBHOOK_ALLOW_PRIVATE_URLS` is on (in-house CRM, tests).
  - Redirects are not followed, replies are cut to 500 characters, and each call times out after 10 s.

## Later

- Pinning the resolved IP for the connection (DNS rebinding), auto-disabling endpoints after long failure, and inbound sync from the CRM (API keys, Phase 22b).
