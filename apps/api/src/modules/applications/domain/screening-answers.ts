import type { QuestionType, ScreeningAnswerInput } from '@recruit/contracts';

/** A job's screening question as stored, knockout rule included. */
export interface QuestionRule {
  id: string;
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
  isKnockout: boolean;
  /** yes_no: "yes" | "no"; number: the minimum; choice: JSON array of accepted options. */
  expectedAnswer: string | null;
}

export interface CheckedAnswer {
  questionId: string;
  prompt: string;
  answer: string;
  /** null for questions that are not knockouts. */
  passed: boolean | null;
}

export interface AnswerCheck {
  answers: CheckedAnswer[];
  problems: { questionId: string; message: string }[];
  knockoutFailed: boolean;
}

function accepted(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** Does a well-formed answer meet the knockout rule? */
function passes(q: QuestionRule, answer: string): boolean {
  switch (q.type) {
    case 'yes_no':
      return q.expectedAnswer === null || answer === q.expectedAnswer;
    case 'number':
      return q.expectedAnswer === null || Number(answer) >= Number(q.expectedAnswer);
    case 'choice': {
      const ok = accepted(q.expectedAnswer);
      return ok.length === 0 || ok.includes(answer);
    }
    case 'text':
      return true;
  }
}

/** Format problems, worded for the candidate; null when the answer is well formed. */
function formatProblem(q: QuestionRule, answer: string): string | null {
  switch (q.type) {
    case 'yes_no':
      return answer === 'yes' || answer === 'no' ? null : 'Answer yes or no';
    case 'number':
      return /^\d+(\.\d+)?$/.test(answer) ? null : 'Enter a number';
    case 'choice':
      return q.options.includes(answer) ? null : 'Pick one of the options';
    case 'text':
      return null;
  }
}

/**
 * FR-CAN-06: checks the answers against the job's questions. Required questions must be
 * answered in the right form; a knockout answer that misses the rule does not block applying,
 * it flags the application for the recruiter.
 */
export function checkAnswers(
  questions: QuestionRule[],
  input: ScreeningAnswerInput[],
): AnswerCheck {
  const given = new Map(input.map((a) => [a.questionId, a.answer.trim()]));
  const known = new Set(questions.map((q) => q.id));
  const problems: AnswerCheck['problems'] = input
    .filter((a) => !known.has(a.questionId))
    .map((a) => ({ questionId: a.questionId, message: 'This question is not on the job' }));
  const answers: CheckedAnswer[] = [];
  let knockoutFailed = false;

  for (const q of questions) {
    const answer = given.get(q.id) ?? '';
    if (!answer) {
      if (q.isRequired) problems.push({ questionId: q.id, message: 'Answer this question' });
      continue;
    }
    const problem = formatProblem(q, answer);
    if (problem) {
      problems.push({ questionId: q.id, message: problem });
      continue;
    }
    const passed = q.isKnockout ? passes(q, answer) : null;
    if (passed === false) knockoutFailed = true;
    answers.push({ questionId: q.id, prompt: q.prompt, answer, passed });
  }
  return { answers, problems, knockoutFailed };
}

/**
 * One answer in the pre-screen chat: a format problem to show the candidate, or whether it
 * passed the knockout rule (null when the question is not a knockout). Empty skips optional ones.
 */
export function checkOne(
  q: QuestionRule,
  raw: string,
): { problem: string | null; answer: string; passed: boolean | null } {
  const answer = raw.trim();
  if (answer === '') {
    return q.isRequired
      ? { problem: 'This one needs an answer', answer, passed: null }
      : { problem: null, answer, passed: null };
  }
  const problem = formatProblem(q, answer);
  if (problem) return { problem, answer, passed: null };
  return { problem: null, answer, passed: q.isKnockout ? passes(q, answer) : null };
}
