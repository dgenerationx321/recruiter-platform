# ADR 0023: AI job-description drafts (Phase 14b)

- Status: accepted
- Date: 2026-12-13
- Requirements: FR-CLI-04 (AI JD generator from a few inputs); the "JD generator" row of
  docs/prd.md §6

## Decisions

- **Asynchronous, like all AI work** (CLAUDE.md: never call AI in a request handler).
  1. `POST /internal/jd-drafts` or `POST /client/jd-drafts` (needs `jobs.job.create`) stores a
     `jd_drafts` row from a few facts: title, seniority, experience range, key skills, location,
     work mode and notes.
  2. The request emits `jd.requested` to the screening queue.
  3. The page polls `GET …/jd-drafts/:id` until the draft is ready. Only the requester can read
     a draft.
- **Generation** goes through the AI gateway (feature `jd_generate`, prompt `jd-draft@1`, the
  screening model).
  - The model must return `GeneratedJdSchema`: a summary, responsibilities, must-haves,
    nice-to-haves, and skill names with a must-have flag.
  - The prompt forbids inventing the company, salary or perks, and forbids discriminatory
    wording.
  - If AI is off (`rules`) or the output fails validation, a template built from the same facts
    stands in. The draft records `mode: rules`, and the UI says it is a template, so nobody
    waits on a failure.
- **Rendering.** `jdHtml` renders the draft with the job description's allow-listed tags only
  (`p`, `h3`, `ul`, `li`) and escapes all text. "Use this draft" fills the editor; the person
  edits and saves as usual.
- **Skills.** Suggested skills join the job's skill list only when they match a master skill
  exactly (case-insensitive). Anything else stays in the text for an admin to add to master
  data.
