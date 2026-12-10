# ADR 0031: Executive dashboard (Phase 18a)

- Status: accepted
- Date: 2026-12-15
- Requirements: docs/prd.md §7.1 (executive dashboard), §7.2 reports 15 (revenue) and 16
  (forecast)

## Decisions

- **Who sees it.** A new permission, `reports.executive.read`, granted only to super admins
  by default. `reports.report.read` at the all scope was not enough, because account managers
  and finance hold it too, and this view shows the whole business's money and AI cost. Custom
  roles can grant it.
- **What it shows** (`GET /internal/reports/executive`):
  - **Money, last 12 months, with GST:** invoiced (by issue date), collected (by date
    received), and outstanding now.
  - **Forecast:** accepted offers not yet joined, each priced with `placementFeePaise` under the
    client's contract in force today. Offers without a contract are counted separately, not
    guessed.
  - **Hiring:** hires this month and over 12 months (joined, including later exits), active
    clients (with a live or paused job), open jobs and positions.
  - **Fill rate:** jobs closed in 12 months that were filled, out of filled plus cancelled.
  - **AI:** runs and cost this month, from `ai_runs`.
  - **Trend and clients:** a six-month trend of hires, invoiced and collected; the top five
    clients by invoiced.
- **Reads only.** Like the other reports (ADR 0021), it reads other modules' tables and never
  writes. Contract pricing goes through the billing module's `ContractDirectory`.
- **UI.**
  - **Business overview** (`/reports/executive`), linked from the top of Reports for those who
    may see it.
  - Two rows of tiles (money, hiring), then separate charts for hires and money, each with one
    measure and one axis. Money is shown short (₹1.4L) with exact amounts in hints.

## Not yet

- A scheduled email digest of this view to founders.
- Per-month targets and comparison with the previous year.
