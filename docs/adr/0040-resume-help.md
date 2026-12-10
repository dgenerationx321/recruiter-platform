# ADR 0040: AI resume help and ATS match (Phase 25)

- Status: accepted
- Requirements: FR-CAN-12 (AI resume help: summary rewrite, bullet improvement, ATS score against a job)

## Decision

- **Where.** Candidates open **Resume help** from their account, or from a job page ("How well does my profile match this job?"). A request is stored (`resume_help`) and queued (`resume_help.requested` to the screening queue); the worker writes it and the page polls. No AI runs in a request handler.
- **The ATS score is counted, not guessed.**
  - It is the share of the job's skills found in the profile's skills, work history or resume text. Matching ignores case, spaces and dots, and must-haves count double.
  - Missing must-haves are listed. Being deterministic, the number cannot drift between runs.
- **The model only rewrites wording**, through the AI gateway (logged in `ai_runs`, output checked with Zod): a summary, up to six stronger bullets taken from the work history, and tips.
  - The prompt forbids inventing numbers, employers or tools.
  - The model gets work facts only: no name, contact or personal details.
  - When AI is off, over budget or fails, built-in suggestions stand in. These are a summary from the facts, tidied bullets with "[add a number]" prompts, and practical tips.
- **Nothing on the profile changes**; candidates copy what they like.
- **Limits.**
  - 10 requests per candidate per day, since each is a model call.
  - The target job must be on the board.
  - The job's title is kept on the request, so the history needs no read of the jobs module.

## Later

- Applying a suggestion to the profile or a resume-builder version in one click.
- A score history per job.
