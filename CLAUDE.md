# Recruit Platform — rules for Claude

## Context

RPO platform: public job board + candidate portal, client portal, internal recruitment workspace, admin.
Source of truth: docs/prd.md (requirements, FR-IDs), docs/hld.md, docs/lld-schema.md, docs/lld-api.md.
Always read the relevant doc section before coding. Reference FR-IDs in commit messages.

## Stack

pnpm + Turborepo monorepo. TypeScript strict everywhere.
API + worker: NestJS, Prisma (MySQL 8), BullMQ (Redis), Elasticsearch 8 client.
Web: Next.js (App Router), Tailwind, shadcn/ui, TanStack Query, React Hook Form + Zod.
Shared Zod schemas live in packages/contracts. Never duplicate DTO types.

## Architecture rules (do not break)

- Modular monolith. Module layout: api/ application/ domain/ infra/ (see docs/lld-api.md §12.4).
- No cross-module repository imports. Use the other module's exported service or a domain event.
- Every business table has org_id; every repository query is scoped by the request context orgId.
- Permissions are checked in the API layer with @RequirePermission('module.resource.action'). UI checks are cosmetic only.
- State changes on jobs, applications, submissions go through the state machine in domain/; never update status columns directly.
- Slow work (parsing, AI, email, export, indexing) goes to BullMQ via the outbox; never call AI in a request handler.
- All AI calls go through modules/ai-gateway, log to ai_runs, validate JSON output with Zod.
- Money in paise (BigInt). Dates stored UTC, shown in IST.
- Soft delete via deleted_at; audit log for create/update/delete and sensitive reads.

## Conventions

- Files kebab-case; classes PascalCase; one use case per file (verb-noun.usecase.ts).
- Errors: throw AppError(code, message); codes in UPPER_SNAKE.
- Tests: unit tests for domain + use cases (Jest), e2e for each controller (supertest + test DB).
- Migrations: never edit an applied migration; create a new one.

## Commands

pnpm dev | pnpm test | pnpm lint | pnpm typecheck | pnpm db:migrate | pnpm db:seed
docker compose -f infra/docker-compose.yml up -d (MySQL, Redis, ES, MinIO, Mailpit)

## Workflow

1. Plan first: list files to create/change and the FR-IDs covered. Wait for approval.
2. Implement schema → domain → use cases → controllers → tests → UI.
3. Run lint, typecheck and tests; fix failures before saying done.
4. Summarise what changed and any TODOs.
