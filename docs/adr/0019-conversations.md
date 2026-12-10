# ADR 0019: Conversations between candidates and our team (Phase 11c)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-CAN-14 (messages inbox with the recruiter: text and attachments)
- Builds on: [ADR 0018](0018-communications.md)

## Decisions

- **One thread per application.** It lives in `conversation_messages` and is owned by the
  communications module. Each candidate talks to "the team working this job" about this job,
  so we need no conversation or participant tables. Any recruiter on the job can answer.
- **Text and documents.**
  - A post holds up to 2,000 characters and, optionally, one PDF, DOC or DOCX file up to 5 MB.
  - The file uses the same checks as a resume, through the new `FileStore.uploadDocument`.
  - Files are stored with the owner type `conversation_message`. They can be downloaded only
    once the virus scan passes (409 before that), through short-lived links:
    `/candidate/conversation-files/:id` and `/internal/conversation-files/:id`.
- **Access.**
  - Candidates see only threads on their own applications.
  - Our team reads with `applications.application.read` on the job and posts with
    `communications.message.send`.
  - A closed application keeps its history but refuses new posts (`CONVERSATION_CLOSED`).
- **Read state.**
  - Opening a thread marks the other side's posts read; each post records its `read_at`.
  - The candidate's list (`GET /candidate/conversations`) shows the latest post and the number
    of unread replies from the team.
- **Notifications.** `conversation.posted` goes to the notifications queue.
  - When the candidate writes, the owner and the job's recruiters get an in-app message. The
    person who wrote is never notified.
  - When the team writes, the candidate gets an in-app message, plus an email if they allow
    email. It links to `/account/messages?application=…`.
- **Freshness.** The thread refetches every 30 seconds while open. Live push (WebSocket or SSE)
  can come later if people need it.

## Not yet

- Replies by email or WhatsApp threading into the conversation (needs inbound provider webhooks).
- Images and other attachment types.
- Client participation (clients talk to our account manager; FR-CLI-11 is Phase 12).
