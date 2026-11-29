# ADR 0003: Client organizations, user audiences and teams (Phase 2a)

- Status: accepted
- Date: 2026-11-29
- Requirements: FR-ADM-01, FR-ADM-03 (UI), FR-CLI-01, FR-CLI-02
- Builds on: [ADR 0002](0002-auth-and-iam.md)

## Organizations module

`organizations` owns the `organizations`, `teams` and `team_members` tables. Client profile fields: display and
registered name, GSTIN (unique, upper case), website, billing address (JSON), account manager, status, version.

- **GSTIN** is validated in `@recruit/contracts` (format, GST state code, mod-36 check character) so the browser
  form and the API apply the same rule. The algorithm is checked against a published valid GSTIN in tests.
- **Status:** `active`, `on_hold` (users still sign in), `archived` (users are signed out at once and cannot sign
  in; no new invites). Nothing is deleted; restoring re-enables access.
- **Account manager** must be an internal user holding the `account_manager` (or `super_admin`) role.
- Edits use optimistic locking (`version`, 409 on conflict) and are audited with before/after snapshots.

## Scope-based reads

The first place permission scopes filter data:

- `organizations.org.read` with scope `own` (account managers) lists and opens only the clients they manage;
  `all` (platform admins) sees every client. Others' clients answer 404, not 403.
- `organizations.team.read` with scope `team` (team leads) lists only teams they lead.
- Managing clients and teams requires scope `all`.

## Archived clients and the auth dependency

Sign-in must refuse users of archived clients, but `organizations` depends on `auth` (to invite and list users).
To avoid a cycle, `auth` declares a port, `ORG_ACCESS_POLICY` (`canSignIn(orgId)`), injected optionally into its
session service; `organizations` provides the implementation from a global module. The check runs at the password
step (before asking for a 2FA code), when issuing any session and on refresh. Archiving also revokes every session
of the org's users through `UserDirectory.revokeOrgSessions`.

## One user-management implementation, three audiences

The invite / list / update / resend / reset-2FA use cases in `auth` take a `UserAudience`:

| Audience                                     | Who uses it                                      | Endpoint                |
| -------------------------------------------- | ------------------------------------------------ | ----------------------- |
| `{ userType: 'internal' }`                   | Platform admins, for staff                       | `/admin/users`          |
| `{ userType: 'client', orgId }`              | Platform admins, for one client                  | `/admin/orgs/:id/users` |
| `{ userType: 'client', orgId: actor.orgId }` | Client admins, for their own company (FR-CLI-02) | `/client/users`         |

A user outside the audience is reported as not found, so one client cannot learn about another's users. Role
assignment still checks the role's user type, so client admins can only grant client roles. `/client/users` takes
the org from the token, never from the request.

`auth` exposes `UserDirectory` (people lookups, user counts per org, org-wide session revocation) so other modules
read user data without touching the `users` table.

## Teams

A team has a lead (must hold `team_lead`) and members (active or invited internal users). Deleting a team is a soft
delete that also removes memberships. `TeamsRepository.memberIdsLedBy()` is exported for "team"-scoped queries in
later modules (jobs, applications).

## UI

`packages/admin-ui` holds the admin screens (clients list/detail/form, users manager, teams) shared by the internal
portal and, for the users manager, the client portal's Team page. New primitives in `packages/ui`: responsive
`DataTable` (table from 768px, cards below), `Dialog` (bottom sheet on phones), native `Select`, `Checkbox`,
`ChoiceRow`, `Textarea`, `EmptyState`.

## Not in this phase

Client contracts (FR-ADM-02), role editor (FR-ADM-04), audit log viewer and masters (Phase 2b), the automatic Prisma
tenancy guard (with the first tenant-owned business data in Jobs), and linking `organizations.industry` to the
industries master.
