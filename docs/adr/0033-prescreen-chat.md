# ADR 0033: Pre-screen chat (Phase 19a)

- Status: accepted
- Date: 2026-12-16
- Requirements: docs/prd.md §6.3 "Pre-screen chatbot" (v2): a web chat that asks the job's
  screening questions and records the answers

## Decisions

- **For sourced candidates.** People who apply on the board already answer the job's
  questions in the form. Candidates our team sources do not. A recruiter (who can move the
  application) sends them a pre-screen link from the pipeline. It needs:
  - an active application;
  - a job with questions;
  - an email or phone number on the profile.
- **The link.**
  - The token is 24 random bytes. It is stored as a SHA-256 hash for lookups, and encrypted
    (`SecretBox`) so the worker can put it in the email and WhatsApp message.
  - It works for 7 days and is the only credential; the candidate does not sign in.
  - Sending again replaces any open chat.
- **The bot is rules, not a model.**
  - It greets the candidate, then asks each question in order, with the job's choices as quick
    replies. Optional questions can be skipped.
  - Each answer is checked with the same rules as the apply form (`checkOne`). Format problems
    come back as the bot's reply, and the questions must be answered in order (409 otherwise).
  - Answers are taken under a row lock and rate limited per link.
  - The transcript is stored turn by turn (`pre_screen_turns`), so the candidate can leave and
    come back.
  - A deterministic bot is predictable, costs nothing and cannot be talked off-script. A model
    adds little to asking fixed questions.
- **On completion.**
  - The answers replace the application's screening answers and set `knockoutFailed`, exactly
    as an applicant's would.
  - `prescreen.completed` goes to:
    - **screening:** the worker writes a summary through the AI gateway (logged to `ai_runs`,
      checked by `PreScreenSummarySchema`), with a rules summary when the model is off or fails.
      The model sees the role and the Q&A only, never the name or contacts. A missed must-have
      always gives "hold".
    - **notifications:** the owner, the sender and the job's recruiters hear about it.
- **Delivery.** `prescreen.sent` emails the link, with a WhatsApp copy when the candidate
  allows WhatsApp. Nothing is sent if a newer link replaced it first.

- **UI (Phase 19b).**
  - **Pipeline drawer.** A **Pre-screen chat** section offers "Send pre-screen" for candidates
    who did not apply on the board. It then shows:
    - the status;
    - the summary with its recommendation, labelled AI or rules ("check the answers before
      deciding");
    - the transcript, behind a toggle.
  - **Candidate site.** `/prescreen/<token>` is a chat page, kept out of search engines and
    sent with no referrer:
    - the bot's and the candidate's bubbles, with a progress bar;
    - quick-reply buttons for yes/no and choices, a box for numbers and text, and Skip for
      optional questions;
    - format problems come back as the bot's reply.

## Not yet

- Running the same chat over WhatsApp messages (two-way) instead of a web page.
- Follow-up questions written by a model from the JD.
