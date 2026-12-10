# ADR 0030: BD leads (Phase 17a)

- Status: accepted
- Date: 2026-12-15
- Requirements: FR-BD-01 (capture employer leads), FR-BD-02 (lead pipeline and conversion)

## Decisions

- **A `leads` module** owns `leads` and `lead_notes`. Stages: New → Contacted → Proposal, then
  Won or Lost. Lost needs a reason and can be reopened.
- **Winning a lead means converting it.** Won is reached only by converting the lead, which
  runs the organizations module's own `CreateOrgUseCase` (now exported). That keeps GSTIN
  checks, account-manager rules and the audit in one place. The lead then records the new
  client's id, and a won lead cannot move again.
  - Converting needs `organizations.org.manage` (all scope) on top of `leads.lead.manage`.
    Only one permission fits the route decorator, so the use case checks the second.
- **Public "Hire with us" form** (`POST /public/leads`, no sign-in, always 202).
  - A hidden `website` field is a honeypot: when it is filled, the submission is dropped
    silently.
  - Limits: 5 submissions per IP per hour (429 beyond), and 3 per email per day (dropped
    silently).
  - A repeat from an email with an open lead adds a note to that lead instead of a duplicate.
- **Who does what.**
  - BD (`leads.lead.manage` own) edits leads they own and can claim unowned website leads.
  - "All" scope (super admin) edits any lead and can assign it to anyone who can manage leads.
  - Account managers and finance read only.
  - Changes use the row version and are audited.

- **UI (Phase 17b).**
  - **Candidate site.** A public **Hire with us** page (`/hire`), linked from the footer and,
    for signed-out visitors, the header. It shows a thank-you on submit.
  - **Workspace.** **Leads** in the main nav:
    - stage filter chips with counts, search, "Only mine", and a new-lead dialog;
    - a detail page with notes, contact details, and stage, owner (all scope) and follow-up
      controls;
    - "Take this lead" for unowned leads, a reason for Lost, and "Won: make a client".
  - The Admin menu now also appears for people who only read invoices or roles.

## Not yet

- Sync with an external CRM through webhooks (FR-BD-03), and self-signup for employers.
- Notifying BD when a website lead arrives (they see it on the board for now).
