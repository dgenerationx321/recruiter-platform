import { type JdDraftRequest, WORK_MODE_PHRASE } from '@recruit/contracts';

export const JD_PROMPT_VERSION = 'jd-draft@1';

export const JD_SYSTEM_PROMPT = `You write job descriptions for an Indian recruitment agency's job board.
Return JSON only, matching the schema you are given:
- summary: 2–4 sentences on the role and why it matters. Plain, specific, no hype words
  ("rockstar", "ninja", "fast-paced", "dynamic").
- responsibilities: 4–7 bullet points, each starting with a verb.
- mustHave: 3–7 requirements a candidate needs, including the experience range if given.
- niceToHave: 0–5 bonuses.
- skills: the skill names to tag the job with (must-haves first, mustHave true for those).
Use only the facts given and what any such role plainly needs; do not invent the company's name,
salary, benefits or perks. Write in British English with Indian conventions (lakh, crore).
Do not include gendered language, age limits or anything discriminatory.`;

/** The facts, as the model reads them. */
export function jdUserMessage(input: JdDraftRequest): string {
  const lines = [
    `Role: ${input.title}`,
    input.seniority ? `Seniority: ${input.seniority}` : null,
    input.minExpYears !== null || input.maxExpYears !== null
      ? `Experience: ${input.minExpYears ?? 0}–${input.maxExpYears ?? `${(input.minExpYears ?? 0) + 5}`} years`
      : null,
    input.skills.length > 0 ? `Key skills: ${input.skills.join(', ')}` : null,
    input.location ? `Location: ${input.location}` : null,
    input.workMode ? `Work mode: ${WORK_MODE_PHRASE[input.workMode]}` : null,
    input.notes ? `Notes from the hiring team: ${input.notes}` : null,
  ];
  return lines.filter(Boolean).join('\n');
}
