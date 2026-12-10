# ADR 0017: Offers, joining and the replacement guarantee (Phase 10a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-CLI-10 (offer and joining updates: offered CTC, joining date, joined or
  no-show), FR-REC-17 (offer, joining and post-joining follow-up on days 1, 30, 60 and 90 for the
  replacement guarantee)
- Builds on: [ADR 0016](0016-interviews.md)

## Decisions

- **Where it lives.** Offers and joinings live in the applications module, like interviews (see
  ADR 0016). Each step moves the application inside its own transaction.
- **Tables.**
  - `offers`: one per application. Offered CTC in paise, offer date, expected joining date, and a
    status of `made`, `accepted`, `declined` or `revoked`.
  - `joinings`: one per application. `joined`, `no_show` or `exited`. It also stores the
    replacement term it was recorded with (`replacement_days`), the guarantee end
    (`replacement_due_by`), and on exit the date, reason and whether a replacement is owed.
  - `joining_follow_ups`: the day 1, 30, 60 and 90 check-ins, each recorded once with an outcome
    and a note.
  - Dates use the `DATE` type and are entered as ISO dates in IST.
- **Stages.**
  - Making an offer moves "Client shortlisted" or "Interview" to "Offered".
  - Recording that the candidate joined moves "Offered" to "Joined" and sets the status to
    `hired`. `decideWorkflow` returns the hired status for the joined stage.
  - A declined offer, or a candidate who never joins, closes the application as `withdrawn`. It
    needs a reason from the `candidate_drop` list (which includes "Did not join").
  - A revoked offer closes the application as `rejected`, with a `client_rejection` reason.
  - These closes go through the new `ApplicationMover.closeInWorkflow`, which `rejectByClient`
    now wraps.
- **Rules** (`domain/offer-rules.ts`, `OFFER_ACTIONS_FROM`).

  | Offer status          | Allowed actions                       |
  | --------------------- | ------------------------------------- |
  | `made`                | accept, decline, revoke, update terms |
  | `accepted`            | revoke, update                        |
  | `declined`, `revoked` | none (final)                          |
  - Once joining is recorded, the offer is history and allows nothing.
  - Joining is recorded once, after acceptance, while the application is active.
  - An exit can be recorded only for a current hire, on or after the joining date.

- **The guarantee.**
  - It runs for `replacement_days` from joining.
  - Until client contracts exist (FR-ADM-02), every joining uses `DEFAULT_REPLACEMENT_DAYS = 90`
    and keeps the value it was recorded with, so a later contract change does not rewrite
    history.
  - A leaver on or before `replacement_due_by` is flagged `replacement_owed`.
- **Check-ins.**
  - They can be recorded from a week before the due date.
  - `GET /internal/follow-ups?due=overdue|week|all` lists pending check-ins for current hires on
    jobs the person can read (`offers.offer.read`, checked per job).
- **Who records what.**
  - Our team needs `offers.offer.manage` on the job.
  - The client admin holds `offers.offer.manage` at org scope and records the offer, the answer
    and the joining (FR-CLI-10). Hiring managers can read offers.
  - Exits and check-ins are ours only.
  - Candidates see their offer's terms and joining date. A revoked offer is hidden, as rejections
    are, until the notice delay has passed.
- **Events.** `offer.made`, `offer.updated` (with the status), `joining.recorded` and
  `joining.exited` all go to notifications.
  - **Offer made:** the candidate gets an email and an in-app message, naming the company only on
    public jobs. Recruiters and client reviewers get in-app messages.
  - **Joined, or did not join:** recruiters, the account manager and client reviewers get in-app
    messages. On joining, the candidate gets a welcome message.
  - **A leaver inside the guarantee:** recruiters and the account manager get a "Replacement due"
    in-app message, with an email to our team.
- `joining.recorded` is also where invoice drafting will start (FR-ADM-09, v2 billing).

## Not yet

- Client contracts with their own replacement term (FR-ADM-02).
- Invoices raised from joinings (FR-ADM-09), credit notes for replacements.
- Reminders for due check-ins (Phase 12, tasks and reminders).
- Offer letters and documents for the candidate (FR-CAN-15, P2).
