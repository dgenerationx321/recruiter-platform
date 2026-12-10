# ADR 0026: Custom roles, AI settings and feature switches (Phase 15c)

- Status: accepted
- Date: 2026-12-13
- Requirements: FR-ADM-04 (role and permission editor: custom roles, scopes), FR-ADM-08 (AI
  settings: score thresholds, monthly spend cap), FR-ADM-12 (feature flags)

## Decisions

- **Custom roles.**
  - Admins holding `iam.role.manage` at the `all` scope create roles for our team or for
    clients. Each role is a name, a description, and permissions with scopes.
  - Client roles may only use the `own` and `org` scopes. `candidates.self.manage` is reserved
    for candidates.
  - System roles stay as the seed defines them. Changing a system role here gives 404 (it is not
    one of the org's custom roles), and the seed keeps system roles in step with the code.
  - A role keeps its user type. Deleting it is refused while anyone holds it (`ROLE_IN_USE`).
  - Every holder's cached permissions are dropped when a role changes, so the change applies on
    their next request.
  - Create, update and delete are audited.
- **AI settings** (`ai.settings` in the settings table):
  - **Mode:** `auto` uses the configured provider; `rules` never calls a model.
  - **Score thresholds:** the strong and possible lines, which the worker uses when it buckets
    a score and the API uses when someone overrides one.
  - **Monthly spend cap:** in US dollars.

  The worker's `AiGateway` falls back to the rules when the mode is `rules` or this month's
  logged cost has reached the cap. `PlatformSettings` caches the settings and the month's spend
  for a minute.

  The settings page also shows this month's runs and cost by feature, read from `ai_runs`.

- **Feature switches** (`platform.features`): job alerts, the resume builder, AI matching, JD
  drafts, candidate messages and WhatsApp copies.
  - `GET /public/features` serves them to every portal. `useFeature` hides entry points: the
    candidate account tabs, "Find matches" and "Draft with AI".
  - The worker enforces the server-side effects. It sends no WhatsApp copies when WhatsApp is
    off, and the alert sweep does nothing when job alerts are off.
- **Writes and caching.** All settings are written through the existing `SettingsService`
  (validated, audited and cached in Redis for 60 seconds, the cache dropped on write).

- **Client stage names** (FR-ADM-06, Phase 15e). A client's own names for pipeline stages are
  stored per client in the settings table (`client:<id>` / `pipeline.stage_names`). Admins edit
  them on the client's page. The pipeline header uses them; keys and categories never change,
  so the stage machine and reports work the same for every client. Per-client stage _sets_ (adding
  or skipping stages) are not offered: the fixed workflow stages carry the consent, QC and
  submission rules.

## Not yet

- Per-org or per-client feature switches and AI settings.
- Prompt version management in the UI.
- Refusing API calls for switched-off features (the switches are an operational on/off, not a
  security boundary).
