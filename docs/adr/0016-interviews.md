# ADR 0016: Interviews (Phase 9a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-CLI-09 (interview rounds: propose slots, assign interviewers, feedback
  scorecard), FR-REC-16 (interview coordination on the client's behalf, reschedule, no-show
  tracking), FR-CAN-13 (interview schedule, reschedule request, add to calendar)
- Builds on: [ADR 0013](0013-consent-and-submissions.md), [ADR 0014](0014-client-review.md)

## Decisions

- **Where it lives.** Interviews sit in the applications module, beside QC, consent and
  submissions. Each of these steps owns a workflow stage and must move the application inside its
  own transaction through `ApplicationMover.advance`. A separate module would need the mover and
  the applications repository's transaction exported, which our module rules do not allow.
  `docs/lld-api.md` §12 names an `interviews` module. We split it out if the steps outgrow this
  module.
- **Tables.**
  - `interviews`: one row per round; `round_no` is unique per application.
  - `interview_participants`: the client users on the panel.
  - `interview_feedback`: one scorecard per interviewer per round; sending it again replaces it.
  - Times are stored in UTC and shown in IST.
- **Round states.**

  | State                   | Meaning                                                                 |
  | ----------------------- | ----------------------------------------------------------------------- |
  | `proposed`              | Several slots offered; the candidate, the client or our team picks one. |
  | `scheduled`             | One fixed time.                                                         |
  | `completed` / `no_show` | The outcome, recorded once the start time has passed.                   |
  | `cancelled`             | Called off, with a reason.                                              |
  - One slot schedules directly; two to five are offered.
  - Rescheduling takes new slots under the same rule, and clears any pending request from the
    candidate.
  - The first scorecard completes a scheduled round.
  - The rules are in `domain/interview-rules.ts`.

- **Stage.** A round can be set up only while the application is active and at "Client
  shortlisted" or "Interview", and the client has shortlisted the submission. The first round
  moves "Client shortlisted" to "Interview" (`WORKFLOW_ENTRY.interview`). Later rounds leave
  the stage as it is.
- **Who does what.**
  - Our team needs `interviews.interview.manage` on the job (assigned scope, as for other
    pipeline work).
  - Client admins and hiring managers now hold `interviews.interview.manage` at org scope, as
    FR-CLI-09 has the client propose slots.
  - Feedback needs `interviews.feedback.create`. Interviewers hold it at "own" scope, so only for
    rounds on their panel. Client admins and hiring managers hold it at org scope.
  - The candidate may pick a slot or ask, once per scheduled round, for another time.
- **Interviewers' view.**
  - An interviewer has `submissions.submission.read` at "own" scope. The client submissions
    endpoints now honour that scope: interviewers see only profiles on their panels.
  - They never see contact details. Reveals now also need `candidates.contact.reveal`, which
    interviewers do not hold (docs/prd.md §3.3).
  - `can.decide` is empty for anyone without `submissions.submission.decide`.
- **The candidate's view.**
  - Rounds that are not cancelled.
  - Offered slots still in the future. The candidate picks a slot by its start time, not by its
    position, so slots dropping out of the list cannot shift the choice.
  - The meeting link, once scheduled.
  - The panel, notes and feedback stay hidden.
  - Offered times turn the tracker label into "Action needed: pick an interview time"; a
    pending consent still comes first. An upcoming round reads "Interview scheduled".
  - "Add to calendar" uses `interviewIcs` from contracts, so the web app builds the `.ics` file
    and no endpoint is needed.
- **Events.** `interview.scheduled` carries a `kind`: proposed, scheduled, rescheduled or
  slot_picked. The others are `interview.cancelled`, `interview.reschedule_requested` and
  `interview.feedback_added`. All go to the notifications queue.
  - The candidate gets an email and in-app message when asked to pick a time, and when a round
    is confirmed, moved or cancelled.
  - The panel gets in-app messages, plus an email once a time is fixed.
  - Our recruiters get in-app messages, and an email when the candidate asks for another time.
  - That request also goes to whoever set the round up.
- **Concurrency.** Changes to a round are version-checked. Two rounds created at once that would
  share a number surface as a conflict.

## Not yet

- Interview reminders arrive with tasks and reminders (FR-REC-15, Phase 12).
- Calendar sync with Google and Microsoft (FR-PLT-08) is v2.
- Clash checks across a panel's other rounds.
