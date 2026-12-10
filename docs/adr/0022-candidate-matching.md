# ADR 0022: Matching database candidates to a job (Phase 14a)

- Status: accepted
- Date: 2026-12-12
- Requirements: FR-REC-06 (AI match: "find best candidates in DB for this job", ranked with
  reasons); the "semantic matching" row of docs/prd.md §6

## Decisions

- **Two steps.**
  1. Elasticsearch recalls and ranks candidates from the `candidates` index.
  2. A pure scoring function (`domain/match-score.ts`) turns each hit into a 0–100 score with
     reasons in words. The recruiter sees why a candidate ranks, not just a number.
- **Recall query** (`CandidateMatcher.matchBody`): a `bool.should` with at least one match.
  - Each job skill is its own clause on `skillIds`, so every skill adds to the score; must-haves
    weigh 3 and nice-to-haves 1.5.
  - The title matches `currentTitle`, `titles` and `headline`.
  - The job description matches the redacted `resumeText` at a low boost.
  - Experience in the job's band adds weight, as does any job location.
  - Candidates already on the job (any status) are excluded with an `ids` clause.
  - Hidden profiles were never indexed.
- **Score.**

  | Part                                                                    | Weight |
  | ----------------------------------------------------------------------- | ------ |
  | Must-have skills covered                                                | 50     |
  | Nice-to-have skills covered                                             | 10     |
  | Experience in the band (half if within a year below or two years above) | 10     |
  | Location match                                                          | 10     |
  | Elasticsearch relevance, relative to the best hit                       | 20     |
  - Reasons name the matched skills, the experience, the location and a short notice period.
  - Missing must-have skills are listed separately.

- **Where it lives.**
  - The jobs module exports `JobGate.matchProfile`: skills, experience band, locations, and the
    description as plain text.
  - The candidates module exports `CandidateMatcher`.
  - The applications module owns the use case, because it decides who is already on the job and
    who may add candidates. Endpoint: `GET /internal/jobs/:id/matches?limit=`, needing
    `applications.application.create` on the job.
- **UI.** The pipeline has **Find matches**. It lists the ranked candidates with their score,
  reasons and missing skills. The recruiter picks some and adds them through the existing tag
  endpoint.
- **No embeddings yet.** Anthropic offers no embedding model, and no embedding provider is
  configured. Lexical recall with structured scoring needs no extra service and is explainable.
  When a provider is chosen:
  - a `dense_vector` field goes into `candidates_v2` and `jobs_v2`, through the versioned
    aliases;
  - a kNN clause joins the `should` list;
  - relevance takes a larger share of the score.

  The AI screening blend (0.8 rubric plus 0.2 rules) stays until then.
