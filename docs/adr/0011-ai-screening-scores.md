# ADR 0011: AI screening scores (Phase 6b)

- Status: accepted
- Date: 2026-12-10
- Requirements: FR-REC-10, docs/prd.md §6.2 steps 2 to 6 and §6.3
- Builds on: [ADR 0010](0010-screening-rubrics.md)

## Decisions

- **When.** Applications are scored in these cases:
  - On creation: `application.created` now also goes to the screening queue.
  - On request: re-run one application, or "Screen unscored" for a job (up to 500 per click).
  - When a rubric is locked: every unranked open application is queued.

  Only a **locked** rubric is used; until then the screening reads `no_rubric`.

- **Blind profile.** The scorer sees the headline, roles, experience, skills, work history,
  education, summary and resume text (up to 14,000 characters). Before the profile leaves the
  worker:
  - E-mails, phone numbers and links are replaced first, then every part of the name.
  - Lines naming protected attributes are dropped: date of birth, age, gender, marital status,
    religion, caste, nationality, parents, spouse, address, photo.
- **Rules first, in code.** The rule checks are:
  - experience within the job's range, with a year of slack either side;
  - for non-remote jobs, a current or preferred place matching a job place;
  - a missed knockout answer.

  Facts that are missing pass. Rule checks flag; they never reject. The rule score is the share
  of checks passed.

- **The model.**
  - It is the mid model, with prompt `screening-score@1`.
  - The rubric and profile go inside `<rubric>` and `<profile>` tags.
  - It returns a 0–5 score per criterion with evidence, a summary, red flags, suggested
    questions, and `injectionSuspected`. An injection attempt becomes a red flag.
  - The output is validated with `ScreeningOutputSchema`.
  - Invalid output is retried by the queue (3 tries). After the last try the screening is
    `needs_review` and a person scores it.
- **Score.**
  - `rubricScore` is the weighted mean of the criterion scores (0–100).
  - `finalScore = 0.6·rubric + 0.25·semantic + 0.15·rules`. Semantic matching arrives in v1;
    a missing part's weight is shared out in proportion, so today it is 0.8·rubric + 0.2·rules.
  - Buckets: 75+ strong, 55–74 possible, under 55 weak.
  - A must-have scored 0 or 1 adds a red flag.
- **Storage.**
  - `ai_screenings` holds the latest screening per application: parts, breakdown, rules,
    summary, flags, questions, an input hash and the rubric version. Every call is also in
    `ai_runs`.
  - `applications.ai_score` and `ai_bucket` hold the ranking value, indexed for sorting.
- **Stage.** A first score moves an active application from **New** to **AI screened**, with a
  `system` history entry and `application.stage_changed`. AI screened is a workflow stage owned
  by this step (ADR 0009); AI never moves anyone to Rejected or Submitted.
- **Override** (docs/prd.md §6.2 step 6). `POST /internal/applications/:id/screening/override`
  takes a score and a reason of at least 10 characters.
  - The override ranks the application.
  - Later re-scores keep the override in place.
  - Overrides are audited, to tune prompts later.
- **Module boundaries.** `ApplicationsModule` exports `ApplicationDirectory`: find an
  application, list a job's open ones, and set its ranking inside the caller's transaction. The
  screening module never touches application tables directly.
- **UI.**
  - Cards show "AI 82" in the bucket's colour, and columns rank by score.
  - The drawer shows the score, its parts, the criterion bars with evidence, the rule checks,
    red flags, questions to ask, re-run and override.
  - The pipeline header has "Screen unscored".
