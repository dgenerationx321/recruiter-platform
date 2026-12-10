# ADR 0025: Resume builder (Phase 15b)

- Status: accepted
- Date: 2026-12-13
- Requirements: FR-CAN-11 (resume builder: templates, live preview, PDF export, multiple versions)

## Decisions

- **Storage.**
  - The table is `resume_builder_docs`, named in docs/lld-schema.md. It is owned by the
    candidates module and holds up to five named versions per candidate.
  - Each version has a template and a JSON `content` validated by `ResumeContentSchema`: basics,
    links, summary, experience with highlights, education and skills.
  - The schema caps every field, so a document cannot grow without bound.
  - On read, the stored content goes back through the schema, so older drafts pick up new
    defaults.
- **Starting point.**
  - "From my profile" (the default) fills the content from the candidate's profile.
    Experience descriptions are split into highlights, one per line or sentence.
  - "Blank" starts empty.
  - Edits stay in the builder; they never change the profile.
- **Saving.** Saves are optimistic. A stale `version` gets 409, so two tabs cannot overwrite
  each other silently.
- **Templates and preview.**
  - Three templates (classic, modern, compact) render the same content on an A4-proportioned
    page.
  - Text is black on white; one restrained accent appears in the modern template.
- **PDF export.** "Download PDF" prints the preview through the browser. Print CSS hides
  everything but the page and sets A4 with no margins, so "Save as PDF" gives a clean file.
  - We need no server-side renderer, no new dependency and no file storage.
  - The file never leaves the candidate's device unless they choose to share it.
- **Endpoints.** `/candidate/built-resumes`: list, create, get, update and delete (a soft
  delete). The candidate sees only their own.

## Not yet

- Uploading a built resume as the profile's resume (a server-rendered PDF would be needed).
- More templates and per-section ordering.
