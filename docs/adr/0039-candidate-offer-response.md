# ADR 0039: Candidates answer offers and upload joining documents (Phase 24)

- Status: accepted
- Requirements: FR-CAN-15 (offer view, accept or decline, document upload for joining)

## Decision

- **Answering the offer.** The candidate portal shows the offer with **Accept** and **Decline** while it is `made` and the application is open.
  - The answer goes through the same `OfferWorkflow.update` as our team's, with the candidate as actor, so the version check, audit, `offer.updated` event and notifications are shared.
  - Declining needs a `candidate_drop` reason and closes the application as withdrawn.
- **Joining documents** (`joining_documents`) can be uploaded once the offer is accepted, unless the candidate did not join. Types:
  - signed offer
  - ID proof
  - address proof
  - education certificate
  - experience or relieving letter
  - payslip
  - bank details
  - photo
  - other

  Uploads are PDF, JPEG or PNG, checked from the bytes, 5 MB each, at most 20 per offer.

- **Virus scan.** A new `file.uploaded` outbox event asks the worker to scan the file. Downloads wait for a clean or skipped verdict.
- **Who sees them.**
  - The candidate and our team (`offers.offer.read`, job-scoped) see the documents. Every download by our team is audited as a sensitive read.
  - Clients do not see them here; the recruiter passes on what the employer needs.
  - The candidate can remove a document until joining is recorded.

## Later

- Requesting specific documents per client or contract.
- E-signing the offer letter.
- Sharing chosen documents with the client.
- Purging joining documents after the guarantee period.
