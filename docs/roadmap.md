## 13. Roadmap

With 3 to 4 developers using Claude Code, the core loop (job, AI screening, QC, client decision) can reach a pilot in about 12 weeks; billing and BD follow by week 28. These are planning estimates; adjust once the team size is confirmed.

| Phase                     | Weeks         | Scope                                                                                                                    |
| ------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Foundation                | 1 to 3        | Monorepo, CI · Auth, RBAC · Orgs, masters · Audit, files                                                                 |
| **MVP**                   | 4 to 12       | Jobs + approval · Candidates, parsing · Pipeline kanban · AI screening · QC + submissions · Client portal v1 · Job board |
| ◆ Gate: pilot live        | after week 12 | 2 clients, real hires                                                                                                    |
| v1: operations            | 13 to 20      | Interviews · Offers, joining · WhatsApp, email · Reports · Resume builder · AI DB matching                               |
| v2: revenue               | 21 to 28      | Billing, GST · BD leads · Calendar sync · Pre-screen chatbot · Executive reports                                         |
| ◆ Gate: revenue in system | after week 28 | Invoices raised from joinings                                                                                            |
| Scale + SaaS              | 29 onward     | White-label SaaS · Mobile apps · Public API · AI interviews                                                              |

Do not start v1 until two real clients are hiring through the MVP; their feedback will reorder v1.

### 13.1 MVP definition of done

- A client can post a job, see it approved and live on the job board.
- Candidates can register, upload a resume (auto-parsed), apply and track status.
- Recruiters can source (applicants, DB search, bulk upload), see AI-ranked lists with reasons, log calls, and send to QC.
- Screeners can pass or send back; consent is captured; submissions reach the client masked.
- Clients can shortlist or reject with reasons; everyone gets email and in-app notifications.
- Audit log, RBAC, backups, monitoring and a staging environment are in place.

### 13.2 Deliberately left out of MVP

Resume builder, interviews module (handled by email and manual updates), WhatsApp, billing, BD leads, AI matching across the database, mobile apps. Each is a separate module plugging into existing events, so adding them later does not touch the core.

### 13.3 Suggested team

- 1 tech lead / architect (you): reviews plans and migrations, owns `CLAUDE.md` and module boundaries.
- 2 full-stack developers: one on candidate and client portals, one on the internal workspace.
- 1 backend developer: AI, search, queues, integrations.
- Part-time: a UI/UX designer for the first 6 weeks, QA from week 8, and 1 or 2 recruiters as pilot users from week 6.

---

## 14. Building it with Claude Code

Work spec-first and one vertical slice at a time: this doc goes into `docs/`, `CLAUDE.md` holds the rules, and each Claude Code session builds one module end-to-end (schema → API → tests → UI) after you approve its plan.

### 14.1 Setup (day 1)

1. Put this Markdown in the repo and split it into `docs/prd.md`, `docs/hld.md`, `docs/lld-schema.md`, `docs/lld-api.md`.
2. Create the repo, add `CLAUDE.md` (below) at the root, and commit before Claude writes any code.
3. Start every task in plan mode; read the plan, correct it, then let Claude implement.
4. Keep sessions small: one module or one feature per session; run `/clear` between unrelated tasks so context stays focused.
5. Add custom commands in `.claude/commands/` for repeated work, e.g. `new-module.md` ("Scaffold module $ARGUMENTS following docs/lld-api.md §12.4, with use cases, events, repository, tests").
6. Make CI the referee: lint, typecheck, unit tests and migration check must pass before you merge Claude's PRs.

### 14.2 CLAUDE.md (starter)

```markdown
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
```

### 14.3 Prompt sequence by phase

Use these as the opening prompt of each session (after plan mode).

1. **Foundation:** "Read docs/hld.md and CLAUDE.md. Scaffold the monorepo (apps/api, apps/worker, apps/web-candidate, apps/web-client, apps/web-internal, packages/contracts, db, ui, config). Add docker-compose with MySQL 8, Redis, Elasticsearch 8, MinIO, Mailpit. Add health endpoints, structured logging with request IDs, env validation, and CI (lint, typecheck, test)."
2. **Auth and IAM:** "Implement modules auth and iam per docs/lld-api.md §12.1 and docs/lld-schema.md (users, roles, permissions, role_permissions, user_roles, refresh_tokens). JWT access + rotating refresh in httpOnly cookies, OTP login for candidates, 2FA TOTP for internal/client users, @RequirePermission guard with scopes, request context with orgId. Seed system roles from PRD §3.3."
3. **Orgs and masters:** "Implement organizations, masters and settings modules (FR-ADM-01, 03, 05) with admin CRUD APIs and an admin UI section in web-internal."
4. **Jobs:** "Implement jobs module: requisition create from client and internal, approval queue, publish, assignments, screening questions, state machine from docs §11 (FR-CLI-03, 05; FR-REC-02, 03, 04). Index jobs to Elasticsearch via outbox events."
5. **Candidates and resumes:** "Implement candidates, files and resumes modules: upload to MinIO/Spaces, virus scan hook, parsing job via ai-gateway with Zod-validated output, dedupe, bulk import (FR-CAN-01–03, FR-REC-07). Index candidates to ES."
6. **Applications and pipeline:** "Implement applications module: apply, tag candidate, configurable pipeline stages, stage machine with reason codes, stage history, kanban API (FR-CAN-06, 07; FR-REC-08, 09)."
7. **AI screening:** "Implement screening module per PRD §6: rubric generation and locking, blind profile builder, scoring job, final score formula with configurable weights, ai_runs logging, override with reason (FR-REC-10)."
8. **QC and submissions:** "Implement qc_reviews, consents, candidate_ownerships and submissions: screener gate, consent request via email/WhatsApp, ownership check, masked resume, client decision API (FR-REC-12, 13; FR-CLI-06, 07; FR-CAN-08)."
9. **Frontends:** one session per portal: candidate job board (SSR + JobPosting schema), client portal (jobs, submissions review), internal workspace (dashboards, search, kanban, screening view).
10. **v1 modules:** interviews, offers/joinings, communications templates, reports, then billing.

### 14.4 Tips that save time

- Ask Claude to write the state machine and its tests first; most bugs in ATS products are illegal status jumps.
- Have Claude generate seed data (5 clients, 50 jobs, 2,000 candidates) early so UI and search feel real.
- After each module, ask for a short ADR in `docs/adr/` if a decision deviated from this doc.
- Review every migration yourself; never let a session drop or rename columns without a plan.

---

## 15. Open questions and decisions

These 14 answers change scope or design; settle them before Phase 1 starts.

### 15.1 Open questions for Kumar

- [ ] Product name and domains ("TalentBridge" is a working title).
- [ ] Revenue model: placement fee %, retainer, per-job, or a mix? Do candidates ever pay?
- [ ] Will client-posted jobs always need our approval, or can trusted clients auto-publish?
- [ ] Should clients see candidate contact details at all, or do we always coordinate interviews?
- [ ] Candidate ownership window per client: 3, 6 or 12 months?
- [ ] Is a separate screener role real in your team today, or does a senior recruiter do QC?
- [ ] Do clients interview directly, or do our recruiters coordinate every round?
- [ ] Is this only for our agency, or do we want to sell it as SaaS to other agencies later (true multi-tenant)?
- [ ] Expected volume in year 1: clients, jobs per month, applicants per job, number of internal recruiters?
- [ ] WhatsApp: do you already have a Business API provider (e.g. Gupshup, Interakt, AiSensy)?
- [ ] Should BD leads live here or in Enterbase?
- [ ] Team size and timeline: how many developers, and is there a fixed launch date?
- [ ] Hosting: DigitalOcean managed MySQL/Redis/OpenSearch-or-self-hosted ES, or another cloud?
- [ ] Mobile apps needed in year 1, or is a responsive PWA enough?

### 15.2 Decisions taken in this draft

| Decision          | Choice                                                                    | Reason                                                                   |
| ----------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Architecture      | Modular monolith + workers                                                | Fast to build, easy to extract services later                            |
| Panels            | 4 apps, role-based views                                                  | Recruiter/screener/lead are roles, not separate products                 |
| Backend           | NestJS + TypeScript + Prisma                                              | Module system and DI fit an expandable platform; team already knows Node |
| Database          | MySQL 8 + Elasticsearch 8 + Redis                                         | Matches existing team expertise and infra                                |
| AI                | Provider-agnostic gateway; small model for parsing, mid model for scoring | Cost control and easy model swaps                                        |
| Tenancy           | `org_id` on every business table                                          | Ready for SaaS without a rewrite                                         |
| Client visibility | Only submitted candidates, contact masked until interview                 | Protects placement fees                                                  |
