# ADR 0018: Templates, outbound messages and channel preferences (Phase 11a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-REC-14 (email, WhatsApp and SMS templates with variables; bulk send;
  delivery status), FR-ADM-07 (template editor), FR-CAN-09 (in-app, email and WhatsApp
  notifications; the candidate controls channels), FR-PLT-02 (user preferences)
- Builds on: [ADR 0015](0015-notifications.md)

## Decisions

- **A `communications` module** (docs/lld-api.md §12) owns two things:
  - `message_templates`: a name, a channel (email, WhatsApp or SMS), a subject for email, a body
    with `{{placeholders}}`, and an active flag.
  - `messages`: one row per outbound message, as sent, with its delivery status.

  It reaches jobs (`JobGate`), applications (the new `ApplicationDirectory.onJob`), candidates
  (the new `CandidateDirectory.contacts`) and preferences (`NotificationPreferences`) only
  through those modules' exported services.

- **Placeholders** are a fixed list: `first_name`, `candidate_name`, `job_title`, `company` and
  `recruiter_name`.
  - Saving a template with any other placeholder fails, naming the unknown one.
  - On a confidential job, `company` reads "our client".
  - Bodies are capped per channel: 5,000 characters for email, 1,024 for WhatsApp, and 480 for SMS
    (three segments).
  - A template keeps its channel. Archived templates cannot be sent but stay linked to old
    messages.
- **Sending** (`POST /internal/jobs/:jobId/messages`) needs `communications.message.send` on
  the job: recruiters on their jobs, team leads on their team's, plus account managers and
  screeners.
  - Templates are filled in **when sent**, and the message row keeps the text the candidate got.
  - A candidate is skipped, and the sender is told why, in four cases:
    - they are not on the job;
    - the application is closed;
    - there is no address for the channel;
    - they turned that channel off.
  - Each queued message emits `message.requested`.
- **Who edits templates.** Team leads and super admins hold `communications.template.manage`.
  Both new permissions are in the catalogue, and the seed syncs role grants.
- **Delivery** happens in the worker.
  1. It claims a queued message by moving it to `sent` before calling the provider, so a retried
     job never sends twice.
  2. It sends on the message's channel.
  3. It records the provider's message id, or `failed` with the error.

  `delivered` is reserved for provider callbacks.

- **Providers.**
  - WhatsApp and SMS sit behind `WhatsAppSender` and `SmsSender`. Until a WhatsApp Business
    provider and a DLT-registered SMS provider are chosen, the log adapters write to the worker
    log (masked in production, with a warning).
  - Email uses the existing SMTP sender. Recruiter-written emails use a plain layout with no
    button.
- **Preferences** (`notification_preferences`, one row per user):
  - The channels are email, WhatsApp and SMS; in-app is always on. A user with no row gets the
    defaults: email on, WhatsApp on, SMS off.
  - People read and change their own at `GET` and `PUT /me/notification-preferences`.
  - Activity notifications respect a candidate's email choice. Staff always get their emails.
  - Candidates who allow WhatsApp, and whose phone we hold, get a WhatsApp copy of the messages
    that need an answer or fix a time: a consent request, interview times offered, an interview
    confirmed, moved or cancelled, and an offer (docs/lld-api.md §11.7). Other messages stay
    email and in-app only.

## Not yet

- Provider webhooks for delivery and read receipts, and inbound replies (WhatsApp and email).
- Two-way conversations with candidates (FR-CAN-14): Phase 11c.
- Delayed "Not selected" emails and digest mode.
- WhatsApp template approval with the provider.
