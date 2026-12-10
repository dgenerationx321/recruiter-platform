# ADR 0034: Search candidates in plain words (Phase 20a)

- Status: accepted
- Date: 2026-12-16
- Requirements: docs/prd.md §6.3 "Natural-language search" (v2): "Java devs in Pune, 3–5 yrs,
  notice under 30 days" → a search query

## Decisions

- **Rules and the masters, not a model.**
  - Recruiters phrase these in a small set of patterns: experience ranges, "4+ years",
    freshers, notice in days or months, "immediate joiners", budgets in lakhs, remote, hybrid
    and on-site. The rest is skills and places.
  - The parser (`parsePlainSearch` in contracts) reads the patterns. The API then matches what
    is left against active skills and locations: by slug, by name (cities carry their state in
    the slug), or by another spelling ("js", "bangalore").
  - It answers instantly in the request, which CLAUDE.md forbids for model calls. It costs
    nothing and is predictable.
- **Phrases are matched longest first** ("react native" before "react"), and each word is
  used once, skills before places. Generic words ("devs", "engineers", "candidates") are
  dropped. Anything left becomes keywords, so nothing typed is silently lost.
- **It fills the form; it does not run a hidden query.**
  - `POST /internal/candidates/search/interpret` (needs `candidates.candidate.search`)
    returns a normal `SearchCandidatesInput`, the names of what it picked, and chips saying
    what it understood.
  - The search page puts these into the existing filters, where the recruiter sees and edits
    every piece before the results load.

## Not yet

- A model fallback for phrasing the rules miss (it would run through the worker and fill the
  form when ready).
- Matching designations and qualifications.
