# Recruit Platform

RPO platform: public job board and candidate portal, client portal, internal recruitment workspace and admin.

- Requirements: [docs/prd.md](docs/prd.md) · Architecture: [docs/hld.md](docs/hld.md)
- Schema: [docs/lld-schema.md](docs/lld-schema.md) · API and code structure: [docs/lld-api.md](docs/lld-api.md)
- Plan: [docs/roadmap.md](docs/roadmap.md) · Decisions: [docs/adr/](docs/adr/)
- Rules for Claude Code and contributors: [CLAUDE.md](CLAUDE.md)

## Quick start

Prerequisites: Node 24, pnpm 12 (`corepack enable`), Docker Desktop.

```bash
pnpm install
cp .env.example .env
pnpm infra:up          # MySQL, Redis, Elasticsearch, MinIO, Mailpit (see infra/README.md)
pnpm db:migrate        # apply migrations to the dev database
pnpm db:seed           # permissions, system roles, demo users
pnpm dev               # API, worker and the three web apps
```

| App                 | URL                            | Health                             |
| ------------------- | ------------------------------ | ---------------------------------- |
| API                 | http://localhost:4000          | `/health/live`, `/health/ready`    |
| API docs (dev only) | http://localhost:4000/api/docs |                                    |
| Worker              | (no UI)                        | http://localhost:4001/health/ready |
| Candidate site      | http://localhost:3000          | `/api/health`                      |
| Client portal       | http://localhost:3001          | `/api/health`                      |
| Internal workspace  | http://localhost:3002          | `/api/health`                      |
| Mailpit             | http://localhost:8026          |                                    |
| MinIO console       | http://localhost:9011          |                                    |

## Signing in (development)

`pnpm db:seed` creates one demo user per role with the password `Recruit@2026!` (override with
`SEED_DEMO_PASSWORD`). Staff and client users set up 2FA in an authenticator app on first sign-in.

| Portal   | Users                                                                                    |
| -------- | ---------------------------------------------------------------------------------------- |
| Internal | `admin@`, `lead@`, `recruiter@`, `screener@`, `kam@`, `bd@`, `finance@talentbridge.test` |
| Client   | `hr@`, `manager@`, `interviewer@acme.test` (Acme Technologies demo org)                  |

Candidates sign in with a one-time code. Email codes arrive in Mailpit (http://localhost:8026); SMS is **off** by
default and an admin can switch it on (`PUT /admin/settings/candidate-login`). With SMS on and no provider configured,
the worker log shows the code. Details: [docs/adr/0002-auth-and-iam.md](docs/adr/0002-auth-and-iam.md).

API calls from a browser need the session cookies plus the `X-CSRF-Token` header (value of the `rp_csrf` cookie) on
POST/PUT/PATCH/DELETE.

## Commands

| Command                                        | What it does                                            |
| ---------------------------------------------- | ------------------------------------------------------- |
| `pnpm dev`                                     | Run every app in watch mode                             |
| `pnpm build`                                   | Build all packages and apps                             |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | Static checks                                           |
| `pnpm test`                                    | Unit tests (no services needed)                         |
| `pnpm test:e2e`                                | E2E tests against the docker-compose services           |
| `pnpm --filter @recruit/e2e test:ui`           | Browser tests of all portals (Playwright)               |
| `pnpm --filter @recruit/e2e screenshots`       | Design-review screenshots at 360/768/1440 px            |
| `pnpm db:migrate` / `pnpm db:seed`             | Prisma migrations and seed (from the Auth/IAM phase on) |
| `pnpm infra:up` / `infra:down` / `infra:reset` | Local data services                                     |

## Layout

```
apps/
  api/            NestJS HTTP API (modular monolith; modules in src/modules)
  worker/         NestJS BullMQ worker (health on WORKER_PORT only)
  web-candidate/  Next.js job board + candidate portal
  web-client/     Next.js client portal
  web-internal/   Next.js recruiter workspace + admin
packages/
  contracts/      Zod schemas and types shared by frontend and backend
  server-core/    Env validation, logging, request context, errors, health (API + worker)
  db/             Prisma schema, migrations, client factory
  ui/             Shared React components and design tokens (docs/design/design-system.md)
  auth-client/    API client (cookies, CSRF, refresh) and React hooks (useMe, useCan)
  auth-ui/        Sign-in, 2FA, account security and admin settings screens
  config/         tsconfig, ESLint (incl. module-boundary rule), Prettier, Jest, Next.js presets
e2e/              Playwright browser tests and screenshot capture
infra/            docker-compose for local development
docs/             Spec, ADRs
```

Every response from the API carries `X-Request-Id`; send your own to correlate logs across services.
Errors always use `{ "error": { "code", "message", "details?", "requestId" } }`.
