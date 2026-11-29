# ADR 0002: Authentication, sessions and RBAC (Phase 1)

- Status: accepted
- Date: 2026-11-29
- Requirements: FR-PLT-01, FR-CAN-01 (one-time-code sign-in), FR-ADM-03, PRD §3.3, NFR Security and Audit
- Builds on: [ADR 0001](0001-foundation-tooling.md)

## Module split

`docs/lld-api.md` §12.4 lists `auth` and `iam`. To avoid a circular dependency:

- **auth** owns identity: users, passwords, 2FA, sessions, one-time codes, emailed links, and internal user
  administration (`/admin/users`), because invite, deactivate and reset-2FA all change credentials and sessions.
- **iam** owns RBAC only: roles, permissions, scopes, `@RequirePermission`, the permission guard and the Redis
  permission cache. It depends on no other module; auth depends on it.
- **settings** (admin-controlled configuration) and **activity-audit** (append-only audit writer) are leaf modules.

## Sign-in flows

| Who                       | How                                                 | Second factor                                       |
| ------------------------- | --------------------------------------------------- | --------------------------------------------------- |
| Internal and client users | Email + password per portal (`internal` / `client`) | TOTP, required (cannot be turned off in production) |
| Candidates                | One-time code by **SMS or email**                   | n/a                                                 |

- **SMS is optional.** The business may never adopt an SMS provider. Candidate sign-in channels are an admin setting
  (`PUT /admin/settings/candidate-login`, `{ smsOtp, emailOtp }`); at least one must stay on. Default: email on,
  SMS off. The setting is checked both when a code is sent and when it is verified, so switching a channel off takes
  effect immediately. The candidate site reads `GET /public/auth/methods` to decide what to show.
- After a correct password the API answers `mfa_required` (with a 5-minute step token) or `mfa_setup_required`
  (15-minute token). Step tokens are JWTs with their own audience, so they can never be used as access tokens.
- A TOTP code is accepted once: the last accepted time step is stored and older-or-equal steps are rejected.
- First-time candidate sign-in creates the account and grants the `candidate` role. DPDP consent capture belongs to
  the Candidates phase.

## Tokens and sessions

- **Access token:** HS256 JWT, 15 minutes, cookie `rp_at` (httpOnly, Secure, SameSite=Lax, path `/`). Also accepted
  as `Authorization: Bearer` for non-browser clients.
- **Refresh token:** 256-bit random, stored only as SHA-256, cookie `rp_rt` (httpOnly, path `/auth`). It rotates on
  every refresh, sliding 30 days, never beyond the session's 90-day cap.
- **Reuse detection:** presenting a rotated token revokes the whole session. Within 10 seconds of rotation it is
  treated as a parallel-tab race instead (`409 REFRESH_CONFLICT`, session kept), so two tabs refreshing together do
  not log the user out. The portal's auth client must retry once on 409.
- **Immediate revocation:** logout, logout-all, deactivation, password reset and 2FA reset write the session ID to
  Redis for one access-token lifetime; the auth guard rejects those tokens at once. If Redis is down the check fails
  open (tokens are signed and at most 15 minutes old).
- **CSRF:** double-submit. `rp_csrf` (readable cookie) must be echoed in `X-CSRF-Token` on every state-changing
  request that carries session cookies. Bearer requests are exempt.
- `jose` is pinned to 5.x because 6.x is ESM-only and Jest runs CommonJS (see ADR 0001).

## Abuse limits (Redis fixed windows)

| What                                    | Limit                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------- |
| Wrong passwords per account and portal  | 5 per 15 min, then `ACCOUNT_LOCKED` (same answer whether or not the account exists) |
| Login attempts per IP                   | 50 per 15 min                                                                       |
| Wrong TOTP codes per user               | 5 per 15 min                                                                        |
| One-time codes per destination / per IP | 5 / 20 per hour, plus 30 s between sends                                            |
| Wrong codes per one-time code           | 5, then the code is dead                                                            |
| Password-reset emails per account       | 3 per hour (silently dropped beyond that)                                           |

Login, forgot-password and OTP responses never reveal whether an account exists; unknown accounts still run an
argon2 verify so timing matches.

## RBAC

- Permission codes (`module.resource.action`) and the 11 system roles from PRD §3.3 live in `@recruit/contracts`
  and are written by an idempotent seed. Scopes: own < team < org < all; a user holding a code through several roles
  gets the widest scope.
- `@RequirePermission(code, { minScope })` on the route. Platform admin routes require scope `all`, which keeps
  client admins (scope `org`) out even though they hold `iam.user.manage`.
- Scope-based row filtering is applied by each business module's repository (from Phase "Orgs" on);
  `currentScope(code)` exposes the scope to use cases.
- Conditional cells of the matrix (client contact reveal after the interview stage, screeners moving only QC stages)
  are domain rules in the owning modules, not role grants.

## Delivery of codes and links

Codes and link secrets are stored hashed for checking plus encrypted (AES-256-GCM, `APP_ENCRYPTION_KEY`) for
delivery. The API writes an outbox event carrying only the challenge ID; the worker's relay publishes it to BullMQ
and the notifications processor decrypts and sends it, skipping challenges that were used, replaced or expired in the
meantime. The encrypted copy is wiped when a challenge is consumed. The dev SMS sender logs messages (codes only
outside production).

## Data

One migration (`init_auth_iam`): `organizations` (minimal), `users`, `roles`, `permissions`, `role_permissions`,
`user_roles`, `user_sessions`, `refresh_tokens`, `auth_challenges`, `audit_logs`, `outbox_events`, `settings`.
ULID `CHAR(26)` keys for rows exposed in URLs. Deleting an organization that still has users or roles is refused
(`ON DELETE RESTRICT`).

## Not in this phase

Login screens and `packages/auth-client` (Phase 1b), candidate email+password and Google sign-in, client admins
managing their own users (FR-CLI-02, with client onboarding), the role editor (FR-ADM-04), recovery codes, the Prisma
tenancy guard, audit log partitioning and viewer, a real SMS provider.
