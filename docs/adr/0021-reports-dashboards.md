# ADR 0021: Reports and dashboards (Phase 13a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-REC-01 (my jobs dashboard with SLA timers, pipeline counts and today's
  tasks), FR-REC-19 (team lead dashboard: recruiter productivity, SLA breaches, funnel per job),
  FR-CLI-12 (client dashboard: open jobs, submissions pending review, interviews this week,
  hires); reports 1, 3, 8, 10 and 11 of the catalogue (docs/prd.md §7.2)

## Decisions

- **The `reports` module is read-only.** For aggregates it queries the hiring tables directly
  through its own `ReportsRepository`: applications, calls, submissions, interviews, offers,
  joinings, tasks and follow-ups. It never writes them.
  - This is the one place where a module reads tables it does not own.
  - The alternative, one aggregate method per owning module, would spread reporting logic
    across ten services for no gain in safety.
  - Every query is scoped to the tenant and to the reader's jobs.
- **Scope** comes from the new `JobGate.idsFor(code)`: `'all'` or the ids of jobs the actor
  reaches with that permission. It reuses the job scope rules: own, team, client and all.
  `reports.report.read` gives:

  | Role                 | Jobs covered   |
  | -------------------- | -------------- |
  | Super admin, finance | All            |
  | Team lead            | Their team's   |
  | Account manager      | Their clients' |
  | Recruiter            | None           |

  Recruiters get their own home instead.

- **The reports.** Each takes `from` and `to` as IST days (default: the last 30) and an optional
  `jobId`.
  - **Funnel.** Applications created in the period, counted by the furthest stage reached.
    Applications keep their stage when they close, so "reached stage N" counts every
    application at N or beyond. The drop-off is measured against the previous step.
  - **Recruiter productivity.** Per recruiter, over the period:
    - L1 calls logged;
    - candidates added (applications they tagged);
    - submissions;
    - interviews, offers and hires on applications they own.

    Rows are sorted by hires, then submissions, then calls.

  - **SLA** (`SLA_HOURS`: 48 for each). Live jobs past the first-submission SLA with no
    submission yet, and submissions the client has not decided past the decision SLA. Both
    show how far over they are.
  - **Offers and joining.**
    - Offers made in the period, by status, with the acceptance rate (accepted ÷ answered).
    - Joinings in the period, with the joining rate (joined ÷ joined plus no-shows).
    - The reasons for declines and no-shows.
  - **Job ageing.** Open jobs in five age buckets, and how many have no submission.
- **Dashboards.**
  - `GET /internal/dashboard` (FR-REC-01) returns:
    - the person's assigned open jobs, with active and submitted counts and an SLA flag;
    - tasks due today and overdue;
    - check-ins due;
    - their submissions this week (from Monday, IST);
    - interviews in the next 7 days on their jobs;
    - the QC queue size, for screeners.
  - `GET /client/dashboard` (FR-CLI-12) returns:
    - open jobs;
    - profiles awaiting review;
    - interviews in the next 7 days (an interviewer sees only their own panels);
    - hires to date;
    - the client's own funnel: submitted, shortlisted, interviewed, offered, joined.

## Not yet

- Time-to-submit and time-to-hire (2), screener quality (4), source effectiveness (6) and
  rejection reasons by job (7). The data is in place; these are further queries.
- AI accuracy and cost (13, 14), revenue and forecast (15, 16): with billing (v2).
- Excel export of each report: with the imports and exports queue.
