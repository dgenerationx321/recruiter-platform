# ADR 0007: Bulk import and candidate search (Phase 4b, backend)

- Status: accepted
- Date: 2026-11-30
- Requirements: FR-REC-07 (bulk upload), FR-REC-05 (database search; saved searches later)
- Builds on: [ADR 0006](0006-candidates-files-resumes.md)

## Bulk import (FR-REC-07)

- **Endpoints.** All need `candidates.candidate.import`:
  - `POST /internal/candidate-imports` (multipart, `file`) stores the upload and queues it.
  - `GET /internal/candidate-imports` lists imports.
  - `GET …/:id` shows progress.
  - `GET …/:id/rows?outcome=&after=` gives the row-by-row report.
  - `GET …/template` downloads the Excel template.
- **Why a separate route.** The resource is not under `/internal/candidates/` because
  `GET /internal/candidates/:id` would otherwise compete with `…/imports`.
- **Accepted files.** The type comes from the bytes and the extension together
  (`detectImportType`, now in `@recruit/server-core` beside `detectResumeType`):
  - a `.zip` of resumes, up to 50 MB and 500 resumes;
  - an `.xlsx` sheet, up to 5 MB and 5,000 rows.
  - Old `.xls` and CSV files are refused with a clear message.
- **Tables.** `import_jobs` holds the kind, status, counts and a person-readable error.
  `import_rows` holds one row per resume or sheet row, with its outcome (`created`, `duplicate`,
  `failed` or `skipped`), a message and the candidate.
- **The job.** The worker runs it on the `imports-exports` queue (concurrency 2, 2 tries).
  - **Retries.** A row's result is written in the same transaction as the candidate it creates,
    so a retry carries on after the last finished row and never adds anyone twice.
  - **Duplicates.** Dedupe rule 1 applies to every row. An email or phone already on file is
    reported as `duplicate` with the existing candidate, who is left unchanged. A race on the
    unique key is reported the same way.
- **Zips.**
  - **Virus scan.** The zip is scanned once by ClamAV, which looks inside archives. Each resume
    taken out inherits that verdict instead of being scanned again.
  - **Unpacking.** Entries are unpacked with `fflate` using the sizes the archive declares. Each
    resume can be at most 5 MB and the whole zip at most 500 MB unpacked, so a small zip cannot
    expand into gigabytes.
  - **Ignored entries.** Folders, `__MACOSX` and hidden files are left out of the report.
  - **Each resume.** It is read through the same pipeline as single uploads (`ResumeIntake` in
    the resumes module). That means text extraction, then the parse (or reuse of an identical
    one), then the fill rule.
  - **Concurrency.** Four resumes are parsed at a time.
  - **When a row fails.** A resume with no email or phone fails, because there is nothing to
    dedupe on.
- **Sheets.**
  - **Reading the file.** `exceljs` reads the first sheet. The header row is found by its
    "Full name" column, so a title line above it is fine, and columns match by header name,
    ignoring case.
  - **Validating each row.** Each row is validated by `ImportRowSchema` in
    `@recruit/contracts`. The failed-row message lists every problem.
  - **Skills and city.** These are matched to master data by name and alias. Unknown names are
    listed on the created row rather than failing it.
- **Template.** The template's Candidates sheet has headers only. Examples and notes sit on a
  separate "How to fill" sheet, so nobody imports the example row by mistake.

## Search (FR-REC-05)

- **Endpoint.** `POST /internal/candidates/search` (`candidates.candidate.search`).
- **Keywords.** Keywords accept `AND`, `OR`, `NOT` (upper case, as on job boards), quoted phrases,
  brackets and a trailing `*`. `booleanKeywords` turns them into Elasticsearch
  `simple_query_string` syntax and escapes any other operator characters, so a query can never
  error. Terms are ANDed across name, titles, skills, employers, summary and resume text, with
  boosts on name, title and skills.
- **Filters.**
  - Skills, matching all or any of them.
  - Experience range in years.
  - Current CTC range and maximum expected CTC, in lakhs.
  - Maximum notice period.
  - Locations: a city matches current or preferred, and a state matches any of its cities.
  - Work modes.
  - Last active within 7, 30, 90, 180 or 365 days.
- **Sorting.** By relevance, most recently updated, or experience.
- **Paging.** Paging is by page number, at most 10,000 results deep. `totalIsLowerBound` says
  when there are more.
- **Elasticsearch finds, the database answers.** The index returns ids and highlights; the
  rows come from MySQL with the usual masking. So a result is never staler than the profile, and
  hidden or deleted profiles drop out even before the index catches up. Highlights are
  HTML-encoded by Elasticsearch, with matches wrapped in `<mark>`.
- **Shared mapping.** The `candidates` mapping moved to `@recruit/server-core`
  (`CANDIDATES_INDEX`), so the worker, which writes, and the API, which reads, share one
  definition.
- **Index prefix.** The API gained `ELASTICSEARCH_INDEX_PREFIX`. Its e2e tests use `test_api_`,
  so they never collide with the worker's `test_` indices.
- **No index yet.** A missing index (a fresh install) returns an empty result.

## Workspace screens (`@recruit/candidates-ui`)

- **`/candidates`: search.**
  - Keywords run when submitted. Submitting the same words again searches again.
  - Filters apply as they change. They sit in a side panel on wide screens and in a dialog on
    phones.
  - The last search is kept in `sessionStorage`, so going back from a profile lands on the same
    results. The screen therefore renders on the client only.
- **`/candidates/:id`: profile.**
  - Contacts are masked until "Reveal contact", and every reveal is logged.
  - Resumes can be uploaded and downloaded here. The page polls while a resume is being read.
  - A banner flags a possible duplicate.
- **`/candidates/new` and `/:id/edit`: the shared `ProfileForm`.**
  - The form checks values with the API's schemas before saving.
  - A duplicate email or phone links to the existing profile.
  - The candidate portal (4c) reuses the form, without contact fields.
- **`/candidates/imports` and `/imports/:id`: imports.**
  - Upload by drag-and-drop or file picker, and download the template.
  - The import page polls its progress and has a report filtered by result.

## Follow-ups

- **Later:**
  - Saved searches and alerts.
  - AI match for a job (FR-REC-06).
  - Attaching a newer resume to a duplicate during import.
  - A CSV export of the import report.
