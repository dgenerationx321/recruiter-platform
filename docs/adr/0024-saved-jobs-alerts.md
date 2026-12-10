# ADR 0024: Saved jobs, job alerts and recommendations (Phase 15a)

- Status: accepted
- Date: 2026-12-13
- Requirements: FR-CAN-10 (job alerts by saved search, daily or weekly), FR-CAN-17 (save jobs,
  recommended jobs)

## Decisions

- **Saved jobs** (`saved_jobs`, keyed by user and job) and **job alerts** (`job_alerts`) belong
  to the jobs module. They are keyed by the candidate's user, so the jobs module needs nothing
  from candidates.
  - Only jobs on the board can be saved. A job that leaves the board drops out of the list.
  - Limits: 200 saved jobs and 5 alerts per candidate.
  - Endpoints:
    - `GET /candidate/saved-jobs` and `GET /candidate/saved-jobs/ids`;
    - `PUT` and `DELETE /candidate/saved-jobs/:jobId`;
    - `GET` and `POST /candidate/job-alerts`, and `DELETE /candidate/job-alerts/:id`.
- **Alert criteria** are a job-board search without paging: keywords, location, work modes,
  employment types and years of experience. An alert needs at least one of these.
  - A new alert starts its window "now", so the first email covers jobs posted after it was
    created.
- **Alert sweep.** It is part of the worker's reminder sweep.
  - An alert is due a day (daily) or a week (weekly) after it last ran.
  - It is claimed by moving `last_sent_at` forward, conditional on the old value, so it runs
    once.
  - It queries the database for board jobs published in the window that match. Every keyword
    must appear in the title or description; location, mode, type and experience narrow
    further.
  - It sends up to 10 jobs as an in-app message and an email, if the candidate allows email.
  - An empty window sends nothing.
  - The database, not Elasticsearch, is the source here, so a just-closed job never goes out.
- **Recommendations** (`GET /candidate/recommended-jobs`) live in the applications module, which
  knows what the candidate already applied to. They use the jobs module's new exported
  `JobBoard` service, whose `recommendBody` query works like this:
  - Board filters are applied.
  - Each skill on the candidate's profile is a separate clause, so more shared skills rank
    higher.
  - The candidate's current and preferred locations add weight, as does an experience range
    that includes theirs.
  - At least one of these must match. Ties go to the newest job.
  - Jobs already applied to are excluded.
- **UI.**
  - A **Save** button on the job page, which is in the sticky mobile bar too. Visitors are
    signed in first and sent back to the job.
  - A **Saved and alerts** page in the account, with saved jobs, recommendations and alert
    management.
