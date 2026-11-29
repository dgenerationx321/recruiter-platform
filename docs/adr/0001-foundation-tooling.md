# ADR 0001: Foundation tooling (Phase 0)

- Status: accepted
- Date: 2026-11-29
- Scope: monorepo scaffold, local infrastructure, health checks, logging, CI (docs/roadmap.md §13, Foundation)

## Context

The spec fixes the stack (docs/hld.md §9.1) but not exact versions or the plumbing every module will share.
Several "latest" releases in November 2026 do not yet work together, so some versions are held back on purpose.

## Decisions

### Versions held back

| Package    | Using | Latest   | Why                                                                                                                         |
| ---------- | ----- | -------- | --------------------------------------------------------------------------------------------------------------------------- |
| NestJS     | 11.2  | 12.x     | Nest 12 ships ESM only; Jest (required by CLAUDE.md) cannot load it without experimental flags across the whole test suite. |
| TypeScript | 5.9   | 7.0      | typescript-eslint supports < 6.1, ts-jest < 7 and @nestjs/swagger ^5.5/^6. One compiler version for every package.          |
| ESLint     | 9.39  | 10.x     | eslint-config-next 16's plugins (react, jsx-a11y, import) do not support ESLint 10 yet.                                     |
| Prisma     | 7.10  | 8.0.0-rc | Prisma 8 is still a release candidate.                                                                                      |
| ES client  | 8.19  | 9.x      | The client must match the Elasticsearch 8 server.                                                                           |

Revisit each when its blocker clears; Dependabot ignores these major updates until then.

### Shared server code: `packages/server-core`

Not in docs/lld-api.md §12.3, added so the API and worker share one implementation of: env loading and Zod validation,
request context (AsyncLocalStorage), pino logging, `AppError` plus the global exception filter (one error envelope,
docs/lld-api.md §12.1), and the health controller. Apps only declare their own probes and env schema.

### Configuration

- Each app validates `process.env` with Zod **before** Nest boots and refuses to start on invalid config. Errors list
  variable names only, never values.
- Local development reads one root `.env`; real environments set variables directly (no file).
- Production forces `LOG_PRETTY` and `API_DOCS_ENABLED` off regardless of flags.

### Logging

- nestjs-pino, JSON lines with `service`, ISO `time`, `level` label and a top-level `requestId`.
- `X-Request-Id` is accepted from callers only if it matches `[A-Za-z0-9._:-]{1,128}` (prevents log injection);
  otherwise a UUID is generated. It is echoed on every response and in every error body.
- Authorization, cookies and secret-named fields (`password`, `otp`, `token`, ...) are redacted.
- 4xx responses log at `warn`, 5xx at `error`. `/health/*` requests produce no request log lines.

### Health checks (NFR Availability)

- `GET /health/live`: process is up; never touches dependencies (used for restarts).
- `GET /health/ready`: pings each dependency with a 3 s timeout; 503 if any is down (used for routing).
  - API: MySQL, Redis, Elasticsearch, object storage (HeadBucket on the configured bucket).
  - Worker: MySQL, Redis. The worker listens on `WORKER_PORT` for these two routes only.
  - Web apps: `GET /api/health`.
- Responses keep the Terminus shape (not the error envelope) so probes can see which dependency failed.
- Apps boot even if a dependency is down; readiness reports it. Redis uses `enableOfflineQueue: false` so commands
  fail fast during an outage instead of piling up.

### Prisma 7

- Uses the MariaDB driver adapter (`@prisma/adapter-mariadb`); `createPrismaClient()` in `@recruit/db` parses the
  `mysql://` URL because the driver does not accept that scheme.
- `prisma.config.ts` replaces the datasource URL in the schema; Prisma 7 no longer reads `.env` itself.
- The generated client loads its engine with a dynamic `import()`, so e2e tests run Jest with
  `--experimental-vm-modules`. Unit tests (domain, use cases) do not touch Prisma and run without it.
- `?allowPublicKeyRetrieval=true` is for the local non-TLS container only; staging/production use TLS.

### Module boundaries (NFR Maintainability)

A local ESLint rule, `recruit/no-cross-module-internals`, fails when code in `src/modules/<a>` imports anything from
`src/modules/<b>` other than its `index.ts`. Each module's `index.ts` exports its Nest module, public service and
domain events. A small in-repo rule was chosen over eslint-plugin-boundaries v7 because the rule is ~50 lines, has its
own tests, and does exactly what CLAUDE.md states.

### Local infrastructure

- `infra/docker-compose.yml` runs MySQL 8.4, Redis 7.4, Elasticsearch 8.19, MinIO and Mailpit.
- Host ports are offset (MySQL 3307, Redis 6380, MinIO 9010/9011, Mailpit 1026/8026) because developer machines
  commonly run a native MySQL on 3306 and other projects' stacks on the default ports.
- The official `minio/minio` and `quay.io/minio/minio` images are no longer published. Local development uses
  `pgsty/minio` (community-maintained build of the same server), pinned to an exact release. Staging and production use
  DigitalOcean Spaces, so this affects local development only. Any S3-compatible server can replace it.

### CI (GitHub Actions)

`checks` (format, Prisma validate, lint, typecheck, unit tests, build), `e2e` (against the docker-compose services) and
`audit` (`pnpm audit --audit-level high`). A pnpm override pins `effect` ≥ 3.22.1 (GHSA-7589-6fvf-x4pw, via the Prisma
CLI). Two moderate advisories in Jest's transitive `glob`/`minimatch` remain until Jest updates them.

## Consequences

- New modules follow `apps/api/src/modules/health` for wiring and must add an `index.ts` public surface.
- Upgrading NestJS to 12 means moving tests to ESM Jest or another runner; record that in a new ADR.
- Not yet in place (later phases): Sentry, metrics, Bull Board, rate limiting, Dockerfiles and deploy jobs,
  migration check in CI (needs the first migration), CSP with nonces for the web apps.
