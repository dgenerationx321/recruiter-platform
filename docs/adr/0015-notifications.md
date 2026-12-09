# ADR 0015: In-app and email notifications (Phase 8a)

- Status: accepted
- Date: 2026-12-11
- Requirements: FR-PLT-02 (notifications engine: in-app and email); groundwork for FR-CAN-09
- Builds on: ADRs [0009](0009-applications-and-pipeline.md) to [0014](0014-client-review.md)

## Decisions

- **One `notifications` table** for in-app messages. Each row has a user, a kind, a title, a
  body and a link, where the link is a path in the reader's own portal. Each row also has a
  `dedupe_key` of `<event>:<outbox id>` with `UNIQUE(user_id, dedupe_key)`. A retried job
  inserts nothing new, and an email is sent only when the in-app row was new, so nobody gets
  the same message twice. People without a login (sourced candidates) get the email only.
- **Planning is pure** (`notification-plan.ts`, unit-tested): event plus context → messages per
  recipient:

  | Event                 | Who is told                                                                                                                                                                              |
  | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `application.created` | The job's recruiters and leads in-app, with a link to the card. An applicant also gets an email receipt that does not name a confidential client.                                        |
  | `consent.requested`   | The candidate, in-app and by email, naming the real client (ADR 0013).                                                                                                                   |
  | `consent.responded`   | The recruiter who asked, in-app.                                                                                                                                                         |
  | `submission.created`  | The client's admins and hiring managers, in-app and by email. The candidate gets "shared with the employer".                                                                             |
  | `submission.decided`  | The submitter, the owner recruiter and the job's recruiters, in-app. The candidate gets only a shortlist, in-app and by email; rejections reach them through the tracker's notice delay. |

  A person in several roles gets one message (`uniqueRecipients`).

- **Emails.** Emails use one activity template (heading, lines, one button) in the existing
  transactional layout. Links are absolute, built from the portal URLs the worker already
  has. Editable templates (FR-ADM-07) replace this later.
- **API.** `GET /me/notifications` returns the latest 30 and the unread count.
  `POST /me/notifications/read` takes `{ ids }` or `{ all: true }`. Both work for any signed-in
  person, on their own rows only.
- **UI.** A `NotificationBell` in the workspace and client headers, and on the candidate site
  when signed in:
  - It shows an unread badge and polls once a minute.
  - Opening an item marks it read and goes to its page.
  - "Mark all read" clears the badge.
- **Deferred:**
  - per-user channel preferences and digests (FR-CAN-09, P1);
  - WhatsApp and SMS for activity;
  - a delayed "Not selected" email;
  - notifications for QC requests (the QC queue covers them).
