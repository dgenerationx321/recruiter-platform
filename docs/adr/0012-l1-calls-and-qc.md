# ADR 0012: L1 calls and QC (Phase 7a)

- Status: accepted
- Date: 2026-12-11
- Requirements: FR-REC-11 (call log, L1 form), FR-REC-12 (screener QC)
- Builds on: [ADR 0009](0009-applications-and-pipeline.md), [ADR 0011](0011-ai-screening-scores.md)

## Decisions

- **Where it lives.** `screening_calls` and `qc_reviews` belong to the applications module,
  not to the screening module listed in docs/lld-api.md §12.4. Both steps move the
  application's stage and read its history, and keeping them together avoids another
  cross-module port. The screening module stays the AI scoring.
- **Workflow transitions.** `WORKFLOW_ENTRY` / `decideWorkflow` in the stage machine list
  where each workflow stage may be entered from:
  - AI screened ← New
  - Consent pending ← L1 done
  - QC passed ← L1 done or Consent pending
  - Submitted ← QC passed

  `ApplicationMover.advance` applies one inside the step's own transaction, with history and
  the event. Nothing writes `stage` directly.

- **L1 call** (`POST /internal/applications/:id/calls`).
  - Any call is logged: interested, not interested, no answer or call back.
  - "Complete L1" needs an interested candidate with current and expected CTC, notice and a
    communication rating. It then moves the card to L1 done through the normal machine, so
    skipping rules still apply. That move is checked before the call is saved, so a refused
    L1 does not leave a half-done record.
- **QC.**
  - `POST …/qc` (needs the move right): available at L1 done or Consent pending, with one
    pending review at a time.
  - `POST …/qc/decision` (needs `screening.qc.decide` on the job, so screeners assigned to
    it):
    - Pass needs every checklist item (fit, communication, CTC, notice, resume) and moves
      the card to QC passed.
    - Send back needs a `qc_send_back` reason and a comment. The stage stays, and the history
      records the send-back.
    - A decision only applies to a still-pending review, so two screeners cannot both decide.
  - `GET /internal/qc-queue` lists pending reviews on jobs the screener may decide, oldest
    first.
- **UI.**
  - The drawer gets a Calls list with "Log call", and a Quality check section: status,
    "Send to QC", and for screeners the checklist with Pass or Send back.
  - The workspace has a "QC queue" page whose rows open the drawer on the pipeline
    (`?open=`).

## Known gap

- PRD §3.3 says screeners move only QC stages. Today a screener assigned to a job also holds
  the job's move right. Tightening this needs per-role stage limits, planned with pipeline
  templates.
