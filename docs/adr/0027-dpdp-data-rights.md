# ADR 0027: Candidates' data rights under the DPDP Act (Phase 15d)

- Status: accepted
- Date: 2026-12-13
- Requirements: FR-ADM-13 (data requests: candidate data export and deletion under DPDP)

## Decisions

- **Self-service, no ticket.** The candidate exercises both rights from "Sign-in and security"
  in the portal:
  - **Access:** `GET /candidate/my-data` downloads JSON.
  - **Erasure:** `POST /candidate/erase` with the typed word DELETE.

  Both are audited (`privacy.data_exported`, `privacy.erased`).

- **What the export contains:**
  - the full profile, including contact details;
  - documents by name;
  - applications: job, company (shown only for public jobs), stage, status;
  - consents and the companies they named;
  - conversation messages;
  - saved jobs (a count), job alerts and built resumes;
  - notification choices.

  Reading spans other modules' tables read-only, as reports do (ADR 0021).

- **Erasure is anonymisation in one transaction.** Applications, submissions, interviews and
  offers are kept as records the clients and our accounts depend on; the person behind them
  stops being identifiable.
  - **The candidate row:** name, contacts, date of birth, headline, titles, pay, location,
    summary and dedupe key are cleared. It becomes hidden and deleted, and loses its link to
    the login.
  - **Deleted:** skills, experience, education, preferred places, built resumes, saved jobs,
    alerts, notification choices and notifications.
  - **Documents:** they lose their text and parsed data and are marked deleted.
  - **Messages:** what the candidate wrote in conversations is replaced with a removal notice.
  - **The login:** it gets a non-routable email, and its phone, name, password and 2FA secret
    are removed. It is disabled and marked deleted.
- **After the transaction commits:**
  - every session ends. Revoking runs its own transaction, which would block on the erasure's
    row locks if it ran inside.
  - the outbox carries `candidate.updated`, so the search index drops the profile.
  - it also carries `candidate.erased`, which the worker picks up on the imports-exports queue:
    - open applications are withdrawn ("Personal reasons", recorded as the system's, with a
      history row and a stage-change event);
    - proposed and scheduled interviews are cancelled;
    - resume and attachment files are deleted from object storage (`FilePurger`).

## Not yet

- Retention jobs that purge long-closed applications and inactive profiles on a schedule.
- An admin queue for requests made outside the portal (email, letter).
