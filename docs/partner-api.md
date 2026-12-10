# Partner API and webhooks

For CRMs, job boards and other systems that exchange data with the platform (FR-BD-03, FR-PLT-09). Super admins manage both on **Admin › Integrations**.

## Calling us: `/partner/v1`

Send the key in every request:

```
Authorization: Bearer rk_<prefix>_<secret>
```

- Each key has scopes: `leads:read`, `leads:write`, `jobs:read`. A missing scope answers `403` with `{ "error": { "details": { "scope": "…" } } }`.
- A wrong, expired or revoked key answers `401`.
- Each key may make 120 requests a minute; over that answers `429` with `retryAfterSeconds`.
- Errors use the platform's usual shape: `{ "error": { "code", "message", "details" } }`.

### Syncing changes

List endpoints return records **changed** since a point, oldest change first:

```
GET /partner/v1/leads?updatedSince=2026-12-01T00:00:00Z&limit=100
→ { "items": [...], "nextCursor": "…" | null }
GET /partner/v1/leads?cursor=<nextCursor>
```

Keep the last `nextCursor` (or the last item's `updatedAt`) and ask again later. `limit` is 1–200 (default 100).

### Endpoints

| Method and path | Scope | What it does |
|---|---|---|
| `GET /partner/v1/leads` | `leads:read` | Leads changed since a point |
| `GET /partner/v1/leads/:id` | `leads:read` | One lead |
| `POST /partner/v1/leads` | `leads:write` | Add a lead: `companyName`, `contactName`, `email`, optional `phone`, `city`, `openings`, `hiringNeeds`. Answers `{ lead, created }`. When an open lead already has that email, `created` is `false` and a note is added instead. |
| `GET /partner/v1/jobs` | `jobs:read` | Jobs that were ever on the public board. `slug` is set while the job is live (page: `<job board>/jobs/<slug>`). `company` is null for confidential jobs. |

Leads added through the API have `source: "partner"`. A CRM that also subscribes to `lead.created` webhooks gets its own leads back and can skip that source.

## We call you: webhooks

We `POST` JSON to your address for each event you picked:

```json
{ "id": "<delivery id>", "type": "lead.created", "createdAt": "…", "data": { "lead": { … } } }
```

Each request also carries these headers:

- `Recruit-Event`: the event type.
- `Recruit-Delivery`: the delivery id. It is the same on retries, so you can ignore repeats.
- `Recruit-Signature: t=<unix seconds>,v1=<hex>`. `v1` is an HMAC-SHA256 of `<t>.<raw body>` keyed with the endpoint's signing secret. Compare in constant time, and reject `t` older than five minutes.

To accept a delivery, answer with any 2xx status within 10 seconds. Anything else is retried after 1 min, 5 min, 30 min, 2 h and 12 h, then marked failed. Admins can send a failed delivery again from the delivery log.

**Events:**

- `lead.created`, `lead.updated` (with `previousStage`), `lead.converted`
- `job.published`
- `application.created`, `application.stage_changed` (with `previous`)
- `submission.created`, `submission.decided`
- `offer.made`
- `joining.recorded`
- `invoice.issued`, `payment.recorded`

Candidate contact details are never sent; candidates appear by id and name.
