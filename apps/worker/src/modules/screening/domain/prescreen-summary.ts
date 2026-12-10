import type { PreScreenSummary } from '@recruit/contracts';

export const PRESCREEN_PROMPT_VERSION = 'prescreen-summary@1';

export interface PreScreenFacts {
  jobTitle: string;
  answers: Array<{ prompt: string; answer: string; mustHave: boolean; passed: boolean | null }>;
}

export const PRESCREEN_SYSTEM_PROMPT = `You help a recruiter at an Indian recruitment agency read a candidate's answers to a job's
screening questions. Return JSON only, matching the schema you are given:
- headline: one sentence a recruiter can scan, about fit for the role.
- strengths: up to 3 short points the answers support.
- concerns: up to 3 short points to check on a call. A must-have answer that missed its rule is
  always a concern.
- recommendation: "hold" if any must-have missed; otherwise "progress" when the answers fit
  the role, or "review" when they are thin or unclear.
Use only what the answers say. Do not guess age, gender, religion, caste or anything personal,
and do not judge writing style or language ability. British English.`;

/** The answers as the model reads them. No name or contact details are sent. */
export function preScreenUserMessage(f: PreScreenFacts): string {
  return [
    `Role: ${f.jobTitle}`,
    'Answers:',
    ...f.answers.map(
      (a, i) =>
        `${i + 1}. ${a.prompt}${a.mustHave ? ' [must-have]' : ''}\n   Answer: ${a.answer || '(skipped)'}${
          a.passed === false ? '\n   Missed the must-have rule.' : ''
        }`,
    ),
  ].join('\n');
}

/** Without a model: the same note built from the knockout results alone. */
export function rulesPreScreenSummary(f: PreScreenFacts): PreScreenSummary {
  const missed = f.answers.filter((a) => a.passed === false);
  const met = f.answers.filter((a) => a.passed === true);
  const skipped = f.answers.filter((a) => a.answer === '');
  return {
    headline:
      missed.length > 0
        ? `Missed ${missed.length} must-have ${missed.length === 1 ? 'question' : 'questions'} for ${f.jobTitle}.`
        : `Met every must-have question for ${f.jobTitle}.`,
    strengths: met.slice(0, 3).map((a) => `${a.prompt} ${a.answer}`.slice(0, 200)),
    concerns: [
      ...missed.map((a) => `${a.prompt} Answered: ${a.answer}`.slice(0, 200)),
      ...(skipped.length > 0 ? [`Skipped ${skipped.length} optional question(s).`] : []),
    ].slice(0, 3),
    recommendation: missed.length > 0 ? 'hold' : met.length > 0 ? 'progress' : 'review',
  };
}
