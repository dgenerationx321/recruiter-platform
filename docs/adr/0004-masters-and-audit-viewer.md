# ADR 0004: Master data and the audit log viewer (Phase 2b)

- Status: accepted
- Date: 2026-11-29
- Requirements: FR-ADM-05, FR-ADM-10
- Builds on: [ADR 0002](0002-auth-and-iam.md), [ADR 0003](0003-organizations-and-teams.md)

## Master tables

Seven reference tables (docs/lld-schema.md §10): `skills`, `designations`, `industries`, `functional_areas`,
`locations`, `qualifications`, `reason_codes`. They share one shape: BIGINT id, `name`, unique `slug`, `aliases`
(JSON array, lower case), `is_active`, `sort_order`, timestamps, `created_by`/`updated_by`, `version`.

- **No `org_id`.** These are platform-wide lists that every client, recruiter and candidate picks from. This is a
  deliberate exception to the "every business table has org_id" rule. Per-client overrides, if they are ever needed,
  would go in a separate table rather than forking the lists.
- **Locations** form a two-level tree: `kind` = `state` (with the GST state code) or `city` (`parent_id` = its
  state). A city's slug includes its state (`aurangabad-bihar`, `aurangabad-maharashtra`), so the same city name
  can exist in two states.
- **Reason codes** have a `category` (`client_rejection`, `candidate_drop`, `qc_send_back`, `job_closure`). Slugs
  are unique per category, so "Salary mismatch" can exist in more than one.
- **Slugs** come from `masterSlug()` in `@recruit/contracts`, which spells out symbols (`C++` → `c-plus-plus`,
  `C#` → `c-sharp`), so near-identical skills stay distinct. The unique index is the final guard against two admins
  adding the same name at once (P2002 → `MASTER_DUPLICATE`, 409, reported on the `name` field).
- **No delete.** Jobs and profiles will keep pointing at master rows, so rows are deactivated instead. Inactive
  rows are hidden from pickers but kept for history. Deactivating a state also hides its cities.
- **Renaming a state** leaves its cities' slugs unchanged. Slugs are only uniqueness keys, never shown or linked.

## API

- `GET/POST /admin/masters/:type` and `PATCH /admin/masters/:type/:id` need `masters.master.manage` with scope
  `all`. `:type` is one of the URL names in `MASTER_TYPES`. Every create and update is audited
  (`masters.master.created` / `.updated`, entity `master`, id `<type>:<id>`), and updates use optimistic locking.
- `GET /masters/:type?q=` is a typeahead for **any signed-in user**. It ranks names starting with the query first,
  then name and alias matches. Results are cached in Redis for 10 minutes under a per-type generation counter
  that every write bumps, so edits show up immediately. If Redis is down, lookups fall back to MySQL. Anonymous
  job-board filters will get their own endpoint with the public job board.
- Admin lists page by offset because they are ordered by `sort_order, name`, not by id.
- One generic repository serves all seven tables through a narrow delegate interface, with a single cast in
  `delegateFor()`.

## Seed

`seedReferenceData` also seeds curated India-focused starter data (`packages/db/src/seed/masters-data.ts`): about
150 skills, 70 designations, 38 industries, 25 functional areas, 36 qualifications, all 36 states/UTs with GST codes,
about 100 hiring cities, and 30 reason codes. The seed is **insert-only** (`createMany` with `skipDuplicates`), so
admin renames and deactivations survive every deploy.

## Audit log viewer

- `GET /admin/audit-logs` filters by area (the action's first segment), action (exact or dotted prefix),
  record type and id, actor email, actor type, and an IST date range (inclusive days, converted to UTC). It pages
  with a cursor on the descending id.
- **Module split.** `activity-audit` owns the table and now exposes `AuditLogReader` for reads. A separate
  `audit-logs` module hosts the endpoint because it needs auth's `UserDirectory` to resolve actor names, and auth
  already depends on `activity-audit`. Putting the endpoint in `activity-audit` would create a cycle.
- **Scope:** `all` only for now. `team_lead` holds `audit.log.read` at scope `team`, but there are no team-owned
  records yet. The team view arrives with the recruitment modules.
- **UI** (`/admin/audit-logs`): a filter panel, the event list (security failures marked red), and a detail dialog
  with metadata and a field-by-field before/after table. Update entries often record only the changed fields in
  `after`, so a field missing there is shown as unchanged, not removed.

## Follow-ups

- Audit **export** (also in FR-ADM-10) goes through the outbox → BullMQ → object storage once the files module
  exists. Exports are slow work and are not built in a request handler.
- Viewing the audit log is not itself audited yet. This should be added as a coarse "audit log opened" event,
  not one per filter change.
- Client organizations can gain an industry, and billing addresses can reference location rows, once jobs and candidates use them.
