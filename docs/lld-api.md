## 11. LLD: State machines, RBAC, events and queues

Three state machines (job, application, submission) carry all business rules; every transition checks a permission, writes history, and emits one domain event that other modules react to.

### 11.1 Job lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> PendingApproval: submit
    PendingApproval --> Live: approve
    PendingApproval --> ChangesRequested: reject
    ChangesRequested --> Draft: resubmit
    Live --> OnHold: pause
    OnHold --> Live: resume
    Live --> FilledClosed: filled
    Live --> Cancelled: cancel
    FilledClosed --> [*]
    Cancelled --> [*]
```

On hold keeps every application and stops the job showing on the job board; Cancelled and Filled are terminal, but a closed job can be cloned into a new requisition.

### 11.2 Application rules

Stages follow the order in Section 4.2. Rules enforced in `stage-machine.ts`:

- Forward moves may skip stages only with permission `applications.application.skip_stage` (team lead and above).
- Moving to **Submitted** requires: QC passed, an accepted consent for this client, no active ownership by another recruiter, and no existing submission of this candidate to this client within the ownership window.
- Moving to **Rejected** or **Withdrawn** requires a reason code; rejected applications can be reopened by a team lead.
- Moves into client-side stages (Shortlisted, Interview, Offered, Joined) can be made by the client or by internal users on the client's behalf; both are logged with `actor_type`.
- **Joined** starts the guarantee timer from the contract's `replacement_days` and triggers invoice drafting.

### 11.3 Submission states (client side)

| State          | Set by           | Next allowed                                   | Side effects                                          |
| -------------- | ---------------- | ---------------------------------------------- | ----------------------------------------------------- |
| Pending review | System on submit | Shortlisted, Rejected, On hold, Info requested | Client notified; 48h SLA timer starts                 |
| Info requested | Client           | Pending review                                 | Recruiter task created                                |
| On hold        | Client           | Shortlisted, Rejected                          | Reminder after 7 days                                 |
| Shortlisted    | Client           | Interview scheduled, Rejected                  | Contact details revealed (logged); recruiter notified |
| Rejected       | Client           | None (reopen by account manager)               | Reason stored; candidate informed after a delay       |

### 11.4 RBAC model

- **Permission code:** `module.resource.action`, e.g. `jobs.job.approve`, `candidates.contact.reveal`.
- **Scope:** `own` (records I own or am assigned to), `team` (my team's), `org` (my organization's), `all` (platform-wide, internal admins only).
- **Resolution:** user → roles → permissions with scope; cached in Redis per user, invalidated on role change.
- **Enforcement:** a NestJS guard checks the code; the repository adds the scope filter (`owner_id`, `team_id`, `org_id`). Field-level masking (phone, email, CTC) happens in response serializers based on permission.
- **Client isolation:** client users can only ever query rows where `client_org_id` equals their own org, enforced in the base repository.

### 11.5 Domain events

| Event                                              | Producer      | Consumers                                                                                    |
| -------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `job.submitted_for_approval`                       | jobs          | notifications (account manager)                                                              |
| `job.published`                                    | jobs          | search (index), screening (generate rubric), notifications (assigned recruiters), job alerts |
| `job.status_changed`                               | jobs          | search, notifications, reports                                                               |
| `candidate.created` / `candidate.updated`          | candidates    | search, dedupe                                                                               |
| `resume.uploaded`                                  | files/resumes | resumes (parse)                                                                              |
| `resume.parsed`                                    | resumes       | candidates (fill profile), screening (if applications pending)                               |
| `application.created`                              | applications  | screening (AI score), notifications, activity                                                |
| `application.stage_changed`                        | applications  | notifications, activity, reports, offers (on Offered), billing (on Joined)                   |
| `screening.ai_completed`                           | screening     | applications (update score), notifications (recruiter)                                       |
| `consent.requested` / `consent.responded`          | submissions   | communications, applications                                                                 |
| `submission.created`                               | submissions   | notifications (client), SLA timer                                                            |
| `submission.decided`                               | submissions   | applications, notifications (recruiter, candidate), reports                                  |
| `interview.scheduled` / `interview.feedback_added` | interviews    | communications (invites, reminders), applications                                            |
| `joining.confirmed`                                | offers        | billing (draft invoice), guarantee timer                                                     |
| `invoice.issued` / `payment.received`              | billing       | notifications (finance, client)                                                              |

Event payloads carry IDs and a version number, never full PII, so queues and logs stay clean.

### 11.6 Queues

| Queue             | Jobs                                                                  | Concurrency                  | Retry                       |
| ----------------- | --------------------------------------------------------------------- | ---------------------------- | --------------------------- |
| `outbox-relay`    | Publish outbox rows                                                   | 1 per instance               | Continuous                  |
| `resume-parse`    | Text extraction + AI parsing                                          | 10                           | 3 tries, exponential        |
| `ai-screening`    | Rubric generation, scoring, summaries                                 | 5 (tuned to API rate limits) | 3 tries, then manual review |
| `search-index`    | Index jobs and candidates                                             | 20                           | 5 tries                     |
| `notifications`   | Email, WhatsApp, SMS, in-app                                          | 20                           | 5 tries, provider fallback  |
| `imports-exports` | Bulk upload, Excel exports, reports                                   | 2                            | 2 tries                     |
| `scheduled`       | SLA timers, reminders, job alerts, retention purge, ES reconciliation | 5                            | 3 tries                     |

### 11.7 Notification matrix (MVP)

| Trigger                 | Candidate                                                   | Client                | Recruiter / screener | Account manager                 |
| ----------------------- | ----------------------------------------------------------- | --------------------- | -------------------- | ------------------------------- |
| Applied                 | Email + in-app confirmation                                 | None                  | In-app (owner)       | None                            |
| Consent requested       | WhatsApp + email                                            | None                  | None                 | None                            |
| Sent for QC / sent back | None                                                        | None                  | In-app               | None                            |
| Submitted to client     | In-app "Shared with employer"                               | Email digest + in-app | None                 | None                            |
| Client decision         | Shortlisted: in-app + email; Rejected: delayed polite email | None                  | In-app               | Rejected in bulk: daily summary |
| Interview scheduled     | WhatsApp + email + calendar invite                          | Calendar invite       | In-app               | None                            |
| SLA breach              | None                                                        | Reminder email        | In-app               | Email                           |
| Joined                  | Congratulations email                                       | None                  | In-app               | In-app                          |

---

## 12. LLD: API design and code structure

One REST API (`/api/v1`) split into **5 audience surfaces** so permissions and rate limits stay simple: `/public`, `/candidate`, `/client`, `/internal`, `/admin`. Each surface calls the same domain services underneath.

### 12.1 API conventions

- **Auth:** short-lived JWT access token (15 min) + rotating refresh token (30 days) in httpOnly, Secure, SameSite cookies; refresh reuse detection revokes the session family. 2FA step for internal and client users.
- **Tenancy:** `org_id` comes from the token, never from the request body. A request-scoped context sets `orgId`, `userId`, `roles`, `permissions` for every query.
- **Validation:** Zod (or class-validator) DTOs shared with frontends via a `contracts` package.
- **Pagination:** cursor-based (`?cursor=…&limit=25`) for lists; `?page=` only for admin tables.
- **Filtering and sorting:** `?filter[status]=live&sort=-publishedAt`.
- **Idempotency:** `Idempotency-Key` header on submit, apply, invoice and payment endpoints.
- **Concurrency:** `version` field on PATCH; 409 on conflict.
- **Errors:** one format `{ "error": { "code": "APPLICATION_DUPLICATE", "message": "…", "details": {…}, "requestId": "…" } }`.
- **Docs:** OpenAPI generated from code at `/api/docs` (internal only).
- **Rate limits:** Redis-based, stricter on `/public` and auth routes.

### 12.2 Key endpoints (sample)

| Method | Path                                                                                      | Purpose                                       | Permission                          |
| ------ | ----------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------- |
| POST   | `/public/auth/otp/send`, `/public/auth/otp/verify`                                        | Candidate OTP login                           | Public, rate-limited                |
| GET    | `/public/jobs`, `/public/jobs/:slug`                                                      | Job board search and detail                   | Public                              |
| POST   | `/candidate/resumes`                                                                      | Upload resume, triggers parsing               | candidate.self                      |
| PATCH  | `/candidate/profile`                                                                      | Update profile                                | candidate.self                      |
| POST   | `/candidate/jobs/:jobId/apply`                                                            | Apply with screening answers                  | candidate.self                      |
| GET    | `/candidate/applications`                                                                 | My applications with candidate-visible status | candidate.self                      |
| POST   | `/candidate/consents/:id/respond`                                                         | Accept/decline sharing with a client          | candidate.self                      |
| POST   | `/client/jobs`                                                                            | Create requisition (goes to approval)         | jobs.job.create (org)               |
| GET    | `/client/jobs/:id/submissions`                                                            | Profiles submitted to this client             | submissions.submission.read (org)   |
| POST   | `/client/submissions/:id/decision`                                                        | Shortlist / reject / hold / request info      | submissions.submission.decide (org) |
| POST   | `/client/interviews/:id/feedback`                                                         | Interview scorecard                           | interviews.feedback.create (own)    |
| GET    | `/internal/jobs?assigned=me`                                                              | My jobs                                       | jobs.job.read (own/team)            |
| POST   | `/internal/jobs/:id/approve`                                                              | Approve and publish                           | jobs.job.approve                    |
| PUT    | `/internal/jobs/:id/assignments`                                                          | Assign recruiters/screeners                   | jobs.assignment.manage              |
| PUT    | `/internal/jobs/:id/rubric`                                                               | Edit and lock AI rubric                       | screening.rubric.manage             |
| POST   | `/internal/candidates/search`                                                             | DB search (ES)                                | candidates.candidate.search         |
| POST   | `/internal/candidate-imports` (+ `GET /`, `/:id`, `/:id/rows`, `/template`)               | Zip/Excel import (async job) and its report   | candidates.candidate.import         |
| POST   | `/internal/jobs/:id/applications`                                                         | Tag candidates to a job                       | applications.application.create     |
| POST   | `/internal/applications/:id/move`                                                         | Change stage with reason                      | applications.application.move       |
| POST   | `/internal/jobs/:id/ai-screen`                                                            | Screen all / selected (async)                 | screening.ai.run                    |
| POST   | `/internal/applications/:id/qc`                                                           | Screener pass/send back                       | screening.qc.decide                 |
| POST   | `/internal/applications/:id/submit`                                                       | Submit to client (consent + ownership check)  | submissions.submission.create       |
| GET    | `/internal/reports/:reportKey`                                                            | Any report with filters                       | reports.report.read                 |
| CRUD   | `/admin/orgs`, `/admin/contracts`, `/admin/users`, `/admin/roles`, `/admin/masters/:type` | Back-office                                   | admin.\*                            |
| GET    | `/admin/audit-logs`                                                                       | Audit viewer                                  | admin.audit.read                    |
| GET    | `/stream/notifications`                                                                   | Server-sent events for in-app notifications   | authenticated                       |

### 12.3 Monorepo structure

```
recruit-platform/
├─ apps/
│  ├─ api/                    # NestJS HTTP API (modular monolith)
│  ├─ worker/                 # NestJS standalone app: BullMQ processors, cron
│  ├─ web-candidate/          # Next.js: public job board + candidate portal (SSR/ISR for SEO)
│  ├─ web-client/             # Next.js: client portal
│  └─ web-internal/           # Next.js: recruiter/screener/lead workspace + /admin section
├─ packages/
│  ├─ contracts/              # Zod schemas, DTO types, API client (shared FE/BE)
│  ├─ db/                     # Prisma schema, migrations, seed (roles, permissions, masters)
│  ├─ ui/                     # Shared React components (shadcn/ui + Tailwind), design tokens
│  ├─ auth-client/            # Token refresh, permission hooks (useCan)
│  ├─ config/                 # eslint, tsconfig, prettier
│  └─ testing/                # Factories, fixtures
├─ docs/                      # PRD, HLD, LLD, ADRs (this doc exported as markdown)
├─ infra/                     # docker-compose (MySQL, Redis, ES, MinIO, Mailpit), nginx, CI
├─ CLAUDE.md
└─ turbo.json / pnpm-workspace.yaml
```

### 12.4 Backend module layout

Modules: `auth`, `iam`, `organizations`, `contracts`, `leads`, `masters`, `jobs`, `candidates`, `resumes`, `applications`, `screening`, `ai-gateway`, `submissions`, `interviews`, `offers`, `billing`, `communications`, `notifications`, `search`, `files`, `collaboration`, `activity-audit`, `reports`, `settings`.

```
apps/api/src/modules/applications/
├─ applications.module.ts
├─ api/
│  ├─ internal.controller.ts      # /internal/... routes
│  ├─ candidate.controller.ts     # /candidate/... routes
│  └─ dto/
├─ application/                   # use cases (one class per action)
│  ├─ move-stage.usecase.ts
│  ├─ tag-candidate.usecase.ts
│  └─ submit-to-client.usecase.ts
├─ domain/
│  ├─ application.entity.ts
│  ├─ stage-machine.ts            # allowed transitions + guards
│  └─ events.ts                   # ApplicationStageChanged, ...
├─ infra/
│  └─ application.repository.ts   # Prisma queries, always scoped by orgId
└─ __tests__/
```

Rules: a module may import another module only through its exported service interface, never its repository; cross-module side effects go through domain events; controllers hold no business logic.

---

