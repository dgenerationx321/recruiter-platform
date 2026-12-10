# ADR 0020: Tasks, reminders and comments (Phase 12a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-REC-15 (tasks and reminders: follow-up calls, interview reminders),
  FR-PLT-06 (comments and mentions on any entity), FR-CLI-11 (comment thread per job or
  candidate with our account manager, with @mentions)
- Builds on: [ADR 0016](0016-interviews.md), [ADR 0018](0018-communications.md)

## Decisions

- **The `collaboration` module** (docs/lld-api.md §12) owns two tables, `tasks` and `comments`.
  Both point at a _subject_: an application, a job or a candidate (`subject_type`,
  `subject_id`). The `Subjects` service decides who may see a subject, using each module's own
  rules through its exported services:
  - **Our team:** job scope for jobs and applications, and `candidates.candidate.read` for
    candidates.
  - **A client:** its own jobs, and their applications once submitted. Never candidates on their
    own.

  These routes have no single route permission, so the use cases load the actor's permissions
  before any scope check.

- **Tasks.**
  - Any internal user can give a task to themselves or to an active colleague. A task has a
    title, a kind (call, follow-up, interview, client or other), a due time, a note and an
    optional subject.
  - The assignee or the creator can complete, reopen or cancel it.
  - `GET /internal/tasks` lists tasks with `scope` set to `mine`, `created` or `subject`, and a
    status filter.
  - Giving a task to someone else emits `task.assigned`.
- **System tasks.** When a client asks for more information on a submission, the worker creates
  a task for the candidate's owner (or the submitter), due in a day (docs/lld-api.md §11.3). A
  unique `source_key` per triggering event makes this idempotent.
- **Reminders.** A worker sweep runs every `REMINDER_POLL_MS` (default one minute).
  - It reminds the assignee of tasks that have fallen due, in-app and by email.
  - It reminds people of interviews starting within `INTERVIEW_REMINDER_HOURS` (24):
    - the candidate in-app, by email, and on WhatsApp if they allow it;
    - the panel and recruiters in-app.
  - Each reminder is claimed with a conditional update (`reminded_at`, `reminder_sent_at`) before
    it is sent, so several workers never send one twice. Messages go through
    `NotifyUseCase.send`, so channel preferences and dedupe apply.
- **Comments.**
  - `internal` comments are notes for our team. `shared` comments, on jobs and applications only,
    form the thread with the client.
  - A client's comments are always shared, and clients only ever see shared ones.
  - Mentions are limited to people who can see the comment. On our side that is the team, plus
    the client's people when the comment is shared. On the client's side it is their colleagues
    and their account manager.
  - Authors can delete their own comments; this is a soft delete and is audited.
  - `comment.posted` is emitted for comments with mentions and for all shared comments:
    - mentioned people get an in-app notification and an email;
    - for a shared comment, the other side of the client line also gets an in-app notification.
      That is the job's team and account manager when the client writes, and the client's
      reviewers when we write.
- The same routes serve both sides (`/internal/comments` and `/client/comments`). The actor's
  user type decides which rules apply.

## Not yet

- Tags on candidates and jobs (FR-PLT-06).
- Recurring tasks, and snoozing a reminder.
- Editing a comment.
