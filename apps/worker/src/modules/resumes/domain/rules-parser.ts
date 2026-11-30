import type { ParsedResume } from '@recruit/contracts';
import { findPhoneNumbersInText } from 'libphonenumber-js';
import type { Vocabulary } from './vocabulary';

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const NOT_A_NAME =
  /\b(resume|curriculum|vitae|cv|profile|summary|objective|email|e-mail|phone|mobile|contact|address|linkedin|github)\b/i;
const NAME_LINE = /^[\p{L}][\p{L}.'’ -]{1,58}$/u;
const EXPERIENCE =
  /(\d{1,2}(?:\.\d{1,2})?)\s*\+?\s*(?:years?|yrs?)(?:\s+of)?(?:\s+\w+){0,3}\s+experience/i;

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/(^|[\s'-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** The first short line of 2–4 words near the top that reads like a person's name. */
function guessName(lines: string[]): string | null {
  for (const line of lines.slice(0, 6)) {
    const words = line.split(' ');
    if (words.length < 2 || words.length > 4) continue;
    if (!NAME_LINE.test(line) || NOT_A_NAME.test(line)) continue;
    return line === line.toUpperCase() ? titleCase(line) : line;
  }
  return null;
}

/**
 * A deterministic, offline stand-in for the AI parser (AI_PROVIDER=rules): email, phone, a
 * likely name, total experience when stated as "N years of experience", and skills found in the
 * text from the skills master. Everything else is left for the person to fill in.
 */
export function rulesParse(
  text: string,
  skills: Vocabulary,
  skillNames: Map<string, string>,
): ParsedResume {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const phone = findPhoneNumbersInText(text, 'IN').find((p) => p.number.isValid());
  const years = EXPERIENCE.exec(text)?.[1];
  return {
    fullName: guessName(lines),
    email: EMAIL.exec(text)?.[0] ?? null,
    phone: phone?.number.number ?? null,
    dateOfBirth: null,
    headline: null,
    currentTitle: null,
    currentCompany: null,
    totalExperienceMonths: years ? Math.round(Number(years) * 12) : null,
    currentCtcLakhs: null,
    expectedCtcLakhs: null,
    noticePeriodDays: null,
    currentCity: null,
    summary: null,
    skills: skills.findIn(text).flatMap((id) => {
      const name = skillNames.get(id);
      return name ? [{ name, years: null }] : [];
    }),
    experiences: [],
    educations: [],
  };
}
