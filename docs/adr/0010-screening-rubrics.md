# ADR 0010: Screening rubrics (Phase 6a)

- Status: accepted
- Date: 2026-12-10
- Requirements: FR-REC-10 (AI screening), docs/prd.md §6.2 step 1 and §6.3
- Builds on: [ADR 0009](0009-applications-and-pipeline.md)

## Decisions

- **One rubric per job** in `job_rubrics`:
  - `criteria` is JSON: `RubricCriterion[]` with a label, description, kind, weight from 1 to
    5, and a must-have flag.
  - `status` is `draft` or `locked`.
  - `source` is `ai` or `manual`.
  - `version` goes up on every change. Scores (6b) will record the version they used.
- **Drafted on publish.** `job.published` now goes to two queues, search index and screening.
  `EVENT_ROUTES` maps an event to a list of queues; the relay adds one job per queue with the
  same `outbox-<id>` job id. Job ids are unique per queue, so retries still cannot duplicate
  work. The screening worker asks the mid model (`AI_SCREENING_MODEL`) through the AI gateway:
  - The prompt version is `rubric-generate@1`.
  - The JD goes inside `<job>` tags as data.
  - The prompt forbids protected attributes as criteria.
  - Location, notice and salary are left out; rule checks handle them in 6b.
  - With `AI_PROVIDER=rules`, a rubric is built from the job's skills and experience range.
- **People's work is never overwritten.** Generation writes only when there is no rubric, or
  when the rubric is still an untouched AI draft. Editing sets `source = manual`. Locking
  freezes the rubric. "New AI draft" hands the rubric back to AI (`source = ai`) and emits
  `rubric.requested`.
- **Who.**
  - Reading needs `screening.ai.read`, so recruiters on the job can see the rubric.
  - Editing, locking, unlocking and requesting a new draft need `screening.rubric.manage`
    (team leads and admins, per PRD §3.3).
  - Every change is guarded by `version` and written to the audit log.
- **Endpoints.**
  - `GET /internal/jobs/:id/rubric` returns `{ rubric | null, generating }`.
  - `PUT /internal/jobs/:id/rubric` saves an edit.
  - `POST /internal/jobs/:id/rubric/lock`, `…/unlock` and `…/regenerate`.
- **UI.** The pipeline page shows the rubric above the board:
  - criteria with a weight meter and must-have badges;
  - an inline editor, Lock, Unlock and "New AI draft";
  - a "drafting…" state that polls until the draft lands.
