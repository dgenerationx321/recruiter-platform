# ADR 0035: Spreadsheet exports (Phase 21c)

- Status: accepted
- Requirements: FR-PLT-07 (import/export with background jobs and progress)

## Decision

- **Three lists can be exported to Excel (.xlsx):**
  - candidate search results (`candidates.candidate.export`, a new permission for team leads and super admins);
  - a job's pipeline (anyone who can read that pipeline);
  - the invoice register (finance, `billing.invoice.read` at all scope).
- **The owning module decides what goes in.** It checks access and fixes the rows when the export is asked for: candidate ids from the same search people see (up to 5,000), a job id, or invoice filters. The worker only builds the file, so access is not decided twice.
- **Contact details** go into candidate and pipeline files only for people allowed to reveal them.
- **Background job.** `export_jobs` holds the request and its progress. The `export.requested` event goes through the outbox to the imports-exports queue. The worker fills the sheet in chunks of 200, reporting progress, then stores the file (`owner_type = export_job`).
- **Only the creator** can see an export and download it, for 7 days.
- **Audit log.** Asking for an export (with the filters) and every download are recorded.
- **Formula injection.** Cells that would start a formula in Excel (`=`, `+`, `-`, `@`) are written as text.
- **UI.**
  - "Export to Excel" on the candidate search, pipeline and invoices pages turns into "Download (N rows)" when the file is ready.
  - "Your exports" on the account page lists recent files.

## Later

- Scheduled exports by email, CSV as well as Excel, and exports of reports.
