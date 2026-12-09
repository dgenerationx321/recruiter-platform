# ADR 0009: Applications and the pipeline (Phase 5b, backend)

- Status: accepted
- Date: 2026-12-10
- Requirements:
  - FR-CAN-06: apply.
  - FR-CAN-07: my applications.
  - FR-REC-08: tag a candidate to a job.
  - FR-REC-09: pipeline, moves, bulk moves and reason codes.
- Builds on: [ADR 0005](0005-jobs.md), [ADR 0006](0006-candidates-files-resumes.md),
  [ADR 0008](0008-public-job-board.md)

## Model

- **Tables.**
  - `applications`: one row per candidate per job (`UNIQUE(job_id, candidate_id)`).
  - `application_stage_history`: every change, with who, when, from, to, reason and note.
  - `screening_answers`: the answer with the question text as it was asked, and `passed` for
    knockouts.
  - `applications.client_org_id` copies the job's client, so client-side queries in phase 8
    never join through jobs.
- **Stages live in code, not a table.** `APPLICATION_STAGES` / `STAGE_DEFINITIONS` in
  contracts follow PRD §4.2. Each stage has a fixed key, a category and the label the candidate
  sees. Per-client pipeline templates (renaming stages) are deferred to the admin phase. They
  will rename the same keys, so no data moves when they arrive.
- **Stage and status are separate.**
  - `stage` is where the application is in the process.
  - `status` is one of `active`, `on_hold`, `rejected`, `withdrawn` or `hired`.
  - Closing keeps the stage, so a reopen returns to it, and reports can see where candidates
    dropped out.

## Stage machine (`domain/stage-machine.ts`)

- **Manual and workflow stages.** Recruiters move cards only into the manual stages: New,
  Shortlisted and L1 call done. The other stages are set by their owning step:
  - AI screened: phase 7, AI screening.
  - Consent pending and QC passed: phase 8, QC.
  - Submitted: phase 8, submission.
  - Client shortlisted, Interview, Offered and Joined: the client's decisions, interviews and
    offers.

  Once an application is submitted, recruiters cannot drag it back; the client's process owns
  it.

- **Skipping.** Moving forward past a manual stage needs `applications.application.skip_stage`
  (a new permission, granted to team leads for their team and to super admins). Workflow
  stages in between do not count as skipped: New → Shortlisted is one step even though AI
  screened lies between them. Backward moves before submission are allowed.
- **Closing and reopening.**
  - Reject needs a `client_rejection` reason.
  - Withdraw needs a `candidate_drop` reason.
  - Hold and resume pause and restart an application at its stage.
  - Reopen needs the skip permission (team lead), as in docs/lld-api.md §11.2.
- **Closed jobs.** On a closed job, applications can only be rejected or withdrawn.
- **Every change goes through `ApplicationMover`.** It checks the reason, asks the machine,
  then writes these in one transaction:
  - the optimistic `version` update;
  - the history row;
  - the audit entry;
  - the `application.stage_changed` event.

  Bulk moves call the same mover per application and report each failure on its own.

## Applying (FR-CAN-06)

- `POST /candidate/jobs/:jobId/apply` with `{ answers }`.
- **Which jobs.** Only jobs on the board, using the same rule as ADR 0008, through `JobGate`.
- **Profile.** The candidate needs a name and a resume. The error lists what is missing
  (`APPLICATION_PROFILE_INCOMPLETE`).
- **Answers.**
  - Required questions must be answered, in the question's format. Problems come back as field
    issues (`answers.<questionId>`).
  - A knockout answer that misses the rule does not block applying. It sets `knockout_failed`
    for the recruiter, so candidates cannot learn the rule by retrying.
- **Duplicates.** A second apply returns `APPLICATION_DUPLICATE` with the existing id. A
  double-click race is caught by the unique key.

## The candidate's tracker (FR-CAN-07)

- `GET /candidate/applications` returns, for each application:
  - the job (the company is null for confidential jobs);
  - the PRD §4.2 candidate label;
  - a timeline with repeats folded.

  It never returns internal stages, notes, reasons or knockout results.

- **Rejection notice delay.** "Not selected" shows only `REJECTION_NOTICE_DELAY_HOURS` (48)
  after a rejection; until then it reads "Under review". Withdraw stays offered during that
  window. Withdrawing a rejection the candidate has not been told about changes nothing, so the
  button does not give the decision away.
- **Withdrawing.** `POST /candidate/applications/:id/withdraw` takes a `candidate_drop`
  reason.

## Our team (FR-REC-08, FR-REC-09)

- **Endpoints.**
  - `POST /internal/jobs/:id/applications` tags candidates (up to 100). Candidates already on
    the job, or missing, are reported rather than failing the batch.
  - `GET /internal/jobs/:id/pipeline` returns active counts per stage, counts per status, and
    what the actor may do.
  - `GET /internal/jobs/:id/applications?status=&stage=&cursor=` returns cards.
  - `GET /internal/applications/:id` returns the detail: answers, history and allowed actions.
  - `POST /internal/applications/:id/move` and `POST /internal/jobs/:id/applications/move`
    (bulk) change stage or status.
- **Scope follows the job.** A recruiter reaches applications on jobs they are assigned to or
  created, a lead their team's, an admin all. Out-of-scope jobs and applications answer 404.
- **Cards carry no contact details.** Hidden profiles still appear on the jobs they are on
  (FR-CAN-16).

## Module boundaries

- `JobsModule` exports `JobGate`: jobs in scope for a permission, open for applying, and
  summaries.
- `CandidatesModule` exports `CandidateDirectory`: cards, which ids exist, and the signed-in
  candidate.
- The applications module reads no job or candidate tables itself.

## Events

- `application.created` and `application.stage_changed` go through the outbox. Screening
  (phase 7) and communications will consume them. Until then the notifications worker
  acknowledges them as skipped, so the outbox drains.
