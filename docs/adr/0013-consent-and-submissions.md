# ADR 0013: Consent and submissions (Phase 7b)

- Status: accepted
- Date: 2026-12-11
- Requirements: FR-CAN-08 (consent prompt), FR-REC-13 (submit to client with consent and
  ownership check)
- Builds on: [ADR 0012](0012-l1-calls-and-qc.md)

## Decisions

- **Consent per application** (`consents`):
  - `purpose` is `share_with_client`; each consent records the client, job and application.
  - It stores the notice version the candidate saw (`share-with-client@1`) and the channel.
  - A recruiter asks at L1 done, which moves the card to Consent pending, or at QC passed,
    where the stage stays.
  - Only one consent can be pending or accepted at a time.
  - The candidate accepts or declines once, in the portal. The answer is audited and emitted
    as `consent.responded`.
  - A decline only records the answer. The recruiter decides what happens to the application.
- **Consent names the real client**, even for a confidential job (`job.company` stays null on
  the board). Under DPDP, consent to share has to say who will see the profile.
- **The candidate's tracker** shows "Action needed: approve sharing" while a consent is
  pending, at any stage, with the notice text and Yes or No.
- **Readiness** (`submitBlockers`, unit-tested) follows docs/lld-api.md §11.2. All of these
  must hold:
  - the job is open;
  - the application is active and at QC passed;
  - the latest consent is accepted;
  - no other recruiter has an active ownership of the candidate for this client;
  - the candidate was not submitted to this client in the last `OWNERSHIP_DAYS` (90) on
    another job.

  The drawer shows the blockers to people who may submit.

- **Submit** (`POST /internal/applications/:id/submit`, `submissions.submission.create`:
  screeners, leads, account managers and admins; "via screener" for recruiters, per PRD §3.3).
  It takes a summary (30 characters or more) and 1–6 key points, then in one transaction:
  - creates the `submissions` row with client status `pending`;
  - creates the ownership for the application's owner recruiter (or the submitter) for 90 days,
    unless one is active;
  - moves the application to Submitted through `decideWorkflow`;
  - writes the audit entry and emits `submission.created`.
- **No masked resume file yet.** The client sees the structured submission card and profile
  with contact details masked (phase 7c). Generating a redacted PDF copy
  (`resume_file_id` in docs/lld-schema.md) is left for later. The column is not created until
  then.
- **Events:** `consent.requested`, `consent.responded` and `submission.created` are routed to
  notifications. They are acknowledged until the communications module sends the e-mails.
