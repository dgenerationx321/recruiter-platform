# ADR 0028: Client contracts (Phase 16a)

- Status: accepted
- Date: 2026-12-14
- Requirements: FR-ADM-02 (contracts per client), groundwork for FR-ADM-09 (invoicing)

## Decisions

- **A new `billing` module** owns `client_contracts`. Other modules read the contract in force
  through its exported `ContractDirectory.activeOn(clientOrgId, day)`.
- **Terms:** fee type (percent of annual CTC, fixed per hire, monthly retainer), replacement
  days, payment terms and a validity period. Fees are entered in rupees and percent, and stored
  as paise and basis points (833 = 8.33%) so no float reaches the database.
- **Periods never overlap.** Exactly one contract (or none) applies on any day, so a joining
  and its invoice can never disagree about terms. An overlapping create or edit is refused with
  `CONTRACT_OVERLAP` (409). Edits use the row version; deletes are soft.
- **Joinings use it.** The guarantee on a joining comes from the contract in force on the
  joining date; without one, the 90-day default from Phase 10 stands.
- **Who:** finance and admins (`billing.contract.manage`, all scope) edit them on the client's
  page; `billing.contract.read` lists them; client users read their own on `/client/contracts`.
  Every change is audited with before and after.
- `placementFeePaise` and `describeFee` live in contracts so invoices (Phase 16b) and the UI
  compute the fee the same way.

## Not yet

- Invoices, GST, credit notes and payments (Phase 16b).
