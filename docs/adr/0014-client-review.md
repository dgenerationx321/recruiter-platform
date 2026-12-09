# ADR 0014: The client's review of submissions (Phase 7c)

- Status: accepted
- Date: 2026-12-11
- Requirements: FR-CLI-06 (see only submitted candidates, masked, with our summary and the AI
  fit summary), FR-CLI-07 (shortlist, reject with reason, hold, request more info)
- Builds on: [ADR 0013](0013-consent-and-submissions.md)

## Decisions

- **Endpoints** (client users, own org only, as client-side permissions are org-scoped):
  - `GET /client/jobs/:jobId/submissions`
  - `GET /client/submissions/:id`
  - `POST /client/submissions/:id/decision`

  Rows are filtered by `submissions.client_org_id = actor.orgId`. Another client's submission
  answers 404.

- **What the client sees.**
  - The name, headline, title, company, experience, location and skills.
  - The work history and education.
  - Current CTC, expected CTC and notice as confirmed on our last "interested" L1 call, or as
    the candidate stated them.
  - Our summary and key points.
  - The AI **bucket** and **summary** only. Criterion scores, evidence and red flags are never
    shown (docs/prd.md §6.3).
- **Contact details** are revealed only once the client shortlists. Every view of them by the
  client is audited (`candidates.contact.viewed_by_client`), and `contact_revealed_at` is set
  on shortlisting. Contact comes from `CandidateDirectory.contact`, which the candidates module
  exports for reveals the caller authorises and logs.
- **Decisions** follow docs/lld-api.md §11.3 (`CLIENT_DECISION_FROM`):

  | From           | Allowed decisions                     |
  | -------------- | ------------------------------------- |
  | Pending        | shortlist, reject, hold, request info |
  | Info requested | shortlist, reject, hold               |
  | On hold        | shortlist, reject                     |
  | Shortlisted    | reject (interviews arrive in v1)      |
  | Rejected       | none (terminal)                       |
  - Reject needs a `client_rejection` reason.
  - "Request info" needs a note.
  - Decisions are guarded by `version`, audited, and emitted as `submission.decided`.

- **Pipeline effects.**
  - Shortlist moves the application Submitted → Client shortlisted. This is a new
    `WORKFLOW_ENTRY` row.
  - Reject closes the application through the stage machine, recorded as the client's
    (`actor_type = client`, `ApplicationMover.rejectByClient`). The candidate then sees
    "Not selected" after the notice delay.
  - Hold and request info change only the submission's client status.
- **The AI summary is read across a module boundary.** The client view reads
  `ai_screenings.summary` through the application's Prisma relation, read-only. Moving it
  behind a screening-module port would add a circular dependency (screening already depends
  on applications) for one text field.
- **UI (web-client).**
  - A job page "Candidates" button leads to `/jobs/[id]/candidates`, with tabs for To review,
    Shortlisted, On hold and Rejected.
  - Cards show the facts, our summary, the fit bucket and skills.
  - A detail dialog shows the work history, education and the contact once shortlisted, with
    Shortlist, Hold, Ask for more info, and Reject (with a reason).
