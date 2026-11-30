# ADR 0006: Candidates, files and resume parsing (Phase 4a)

- Status: accepted
- Date: 2026-11-29
- Requirements: FR-CAN-02, FR-CAN-03, FR-REC-07 (manual add, parse, dedupe), FR-PLT-03, FR-CAN-16
  (visibility only)
- Builds on: [ADR 0004](0004-masters-and-audit-viewer.md), [ADR 0005](0005-jobs.md)

## Tables

`files`, `candidates`, `candidate_experiences`, `candidate_educations`, `candidate_skills`,
`candidate_preferred_locations`, `candidate_documents` and `ai_runs` (docs/lld-schema.md §10.1).
`import_jobs` arrives with bulk import in 4b, where it is first used.

- **Ownership.** A candidate belongs to the agency (`org_id` = platform org), with or without a login.
  `user_id` links the candidate's own account. It is unique, so a login has at most one profile.
- **Contacts.** Email is stored lower-cased and phone in E.164. Both are unique per org, which is
  dedupe rule 1 enforced by the database.
- **PII at rest.** It is protected by volume encryption, not column encryption, because dedupe needs
  equality lookups on email and phone. Audit entries never carry contact values: the snapshot says
  only whether each one is set.
- **Derived columns.** `profile_score` (0–100 completeness), `dedupe_key` and
  `possible_duplicate_of_id` are recomputed after every write, by the API and by the parser alike.
  The score formula is `profileScore` in `@recruit/contracts`.
- **Dates.** Work history is month-precise and stored as the first day of the month (`DATE`). The API
  speaks `YYYY-MM`.

## Dedupe (FR-REC-07)

1. **Same email or phone means the same person.**
   - Adding or editing a candidate with a contact that is already on file answers
     `409 CANDIDATE_DUPLICATE`, with the existing `candidateId`.
   - A unique-key race gives the same answer.
   - When a parsed resume carries someone else's contact, the contact is left off and the profile
     is flagged as a possible duplicate of that person.
2. **Same name and date of birth is only a hint.**
   - The dedupe key is a SHA-256 of the sorted, lower-cased name words plus the date of birth.
   - A match sets `possible_duplicate_of_id` for a person to check. A merge screen comes later.

## Candidate portal (FR-CAN-02, FR-CAN-03)

- **First visit.** `GET /candidate/profile` creates the profile on the first visit.
- **Claiming a profile.** If our team already holds a profile with an email or phone the candidate
  has verified by one-time code, that profile is linked to the login instead of creating a new one.
  This is audited as `candidates.candidate.claimed`. Unverified contacts never claim a profile.
- **Profile edits.** `PATCH /candidate/profile` uses optimistic locking on `version`. Email and phone
  are the login identities and cannot be changed here.
- **Resume suggestions.** A candidate's own resume is parsed into a suggestion,
  `GET /candidate/resumes/:id/suggestion`. Nothing reaches the profile until the candidate saves it.
  `POST …/review` records that they went through the suggestion.

## Workspace (FR-REC-07)

- **Endpoints.**
  - `GET` / `POST /internal/candidates`: list and add.
  - `GET` / `PATCH /internal/candidates/:id`: read and edit.
  - `POST /internal/candidates/:id/resumes`: upload a resume.
  - `GET /internal/candidates/:id/resumes/:docId/download`: download a resume.
- **New permission.** `candidates.candidate.manage` lets a user add and edit candidates. It is
  granted wherever candidate read access already is.
- **Contact masking.** Contacts are masked in every response, for example `r•••@example.com` and
  `+91 98•••••210`. `POST …/reveal-contact` needs `candidates.contact.reveal` and is audited every
  time.
- **Resume downloads** are audited as sensitive reads.
- **Resumes our team uploads** fill only the profile's empty fields. Lists (work history,
  education) are filled only when they are empty. Skills gain the resume's matched skills that the
  profile does not have yet. Nothing anyone typed is overwritten.

## Files (FR-PLT-03)

- **Upload checks.** Uploads go through the API as multipart, at most 5 MB. The type is detected from
  the bytes:
  - PDF: `%PDF-`.
  - DOCX: a zip containing `word/document.xml`.
  - DOC: an OLE container, accepted only with a `.doc` name.
    The browser's MIME type and the file name are not trusted. The stored name is cleaned of paths and
    control characters.
- **Storage.** Objects go to the private bucket under `resumes/<candidateId>/<fileId>.<ext>`, with a
  SHA-256 checksum. The `files` row joins the caller's transaction.
- **Downloads.** Downloads use five-minute signed URLs, and only after the virus scan has passed
  (`clean`, or `skipped` where scanning is off). `S3_PUBLIC_ENDPOINT` signs links with the host
  browsers reach.
- **Virus scan.** The worker scans before parsing. clamd is called with `INSTREAM` over TCP, so
  nothing is written to disk.
  - `FILE_SCAN_MODE=off` is the local default and marks files `skipped`.
  - The worker refuses to start in production unless the mode is `clamav`.
  - A clamd error fails the job and lets it retry, so an unscanned file never gets through.
  - ClamAV is in docker-compose under the `scan` profile.

## Parsing pipeline (worker, queue `resume-parse`: concurrency 10, 3 tries)

The upload writes `resume.uploaded`. The parse then runs these steps:

1. Scan the file.
2. Extract the text. PDF uses `unpdf`, DOCX uses `mammoth` and DOC uses `word-extractor`.
3. Normalise the text and hash it.
4. Reuse an earlier parse of identical text (so the AI is not paid twice), or else call the AI
   gateway.
5. Clean the result: clip lengths, normalise contacts and drop malformed dates or numbers.
6. Match skills and the current city to master data, by name and alias.
7. Store the result on the document, apply the fill rule, refresh the derived columns, and write
   `resume.parsed` (plus `candidate.updated` after a fill).

How it ends when a parse cannot succeed:

- Files with no text layer (scanned images) and files that cannot be read end as `failed`, with a
  message written for people.
- Infected files end as `rejected`.
- After the last retry, or on a non-retryable AI error such as a refusal, the document is marked
  `failed` so people know to fill the profile in by hand.

## AI gateway

`modules/ai-gateway` (worker) is the only code that calls a model.

- **Structured output.** `structured()` takes a Zod schema. Claude answers through the SDK's
  structured output (`messages.parse` + `zodOutputFormat`), and the output is validated again
  before use.
- **Ledger.** Every call, including failures and refusals, writes an `ai_runs` row. The row holds
  the feature, provider, model, prompt version, input hash, tokens, cost in micro-USD, latency and
  the related entity.
- **Parsing model.** Resume parsing uses `claude-haiku-5-5` (`AI_RESUME_PARSE_MODEL`) at low effort.
  The prompt is `resume-parse@1`. The resume is passed as data inside `<resume>` tags, and the prompt
  tells the model to ignore instructions found in it. Protected attributes are not extracted.
- **Provider choice.** `AI_PROVIDER` is `anthropic` when `ANTHROPIC_API_KEY` is set, otherwise
  `rules`.
- **Rules parser.** The rules parser is deterministic and offline. It reads email, phone, a likely
  name, "N years of experience", and skills named in the text from the skills master. Local
  development and every automated test use it.

## Search (`candidates_v1` behind alias `candidates`)

- **What triggers indexing.** `candidate.created`, `candidate.updated` and `resume.parsed` rebuild
  the document from the current row.
- **Versioning.** Writes use `external_gte` on the row version. Derived-column updates keep the
  version, which is why it is `gte`.
- **Hidden profiles.** Hidden and deleted profiles are removed from the index.
- **No contacts.** Email and phone are never indexed. They are also stripped from the resume text,
  which is kept to 30,000 characters.
- **Shared code.** The jobs and candidates indexes share `VersionedIndex` (alias, creation race,
  versioned writes).

## Follow-ups

- **4b:** bulk import (zip of resumes, Excel template) on the `imports-exports` queue with
  `import_jobs`; ES-backed search API (FR-REC-05 filters); the workspace screens.
- **4c:** the candidate portal screens (upload, confirm parsed details, profile editor).
- **Later:**
  - A duplicate merge screen.
  - Saved searches.
  - OCR for scanned resumes.
  - Embeddings (`candidates_v2`).
  - Candidate data export and deletion (FR-ADM-13).
  - Account changes to email and phone.
