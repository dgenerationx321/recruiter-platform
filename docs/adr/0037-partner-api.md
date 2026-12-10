# ADR 0037: Partner API keys and /partner/v1 (Phase 22b)

- Status: accepted
- Requirements: FR-PLT-09 (public REST API for partners), FR-BD-03 (CRM sync, inbound side)

## Decision

- **Keys.** Super admins issue keys on Admin › Integrations with scopes `leads:read`, `leads:write` and `jobs:read`, and an expiry (90 days to 2 years, or never).
  - The key `rk_<10-char prefix>_<43-char secret>` is shown once.
  - Only the prefix and a SHA-256 of the secret are stored, and they are compared in constant time.
  - Revoking takes effect at once. Creating and revoking keys are audited.
- **Guard.** `/partner/v1/*` routes are `@Public()` for staff auth and use `ApiKeyGuard` with `@ApiScope(...)`.
  - Each key has its own rate limit of 120 requests a minute.
  - `last_used_at` is written at most once a minute.
- **Where endpoints live.** Partner endpoints sit with their data (leads module, jobs module), which import the guard from `integrations`, so module boundaries hold.
- **Sync paging.** Lists order by `updated_at, id`. `updatedSince` starts a sync and an opaque cursor continues it; both tables got an `(updated_at, id)` index.
- **Inbound leads.**
  - A lead from a CRM gets `source = partner`, is audited as a system action naming the key, and raises `lead.created` (so webhooks fire).
  - An open lead with the same email gets a note instead of a duplicate.
- **Jobs.** Jobs that were ever on the public board are listed, with their client hidden when confidential, matching the board. `slug` is set only while the job is on the board.
- **Docs.** `docs/partner-api.md` documents the API and the webhooks for partners.

## Later

- Client-scoped keys, so a client's own HRIS can read its submissions.
- Write access beyond leads.
- OpenAPI publishing of `/partner/v1`.
