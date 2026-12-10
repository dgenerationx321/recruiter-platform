import { RESUME_HELP_LIMITS, type ResumeRewrite } from '@recruit/contracts';

/** What the resume help reads about the candidate: no name, contact or personal details. */
export interface ResumeProfile {
  headline: string | null;
  currentTitle: string | null;
  totalExpMonths: number | null;
  summary: string | null;
  skills: string[];
  experiences: { title: string; company: string; description: string | null }[];
}

export interface ResumeTarget {
  title: string;
  skills: { name: string; mustHave: boolean }[];
}

export const RESUME_HELP_PROMPT_VERSION = 'resume-help@1';

export const RESUME_HELP_SYSTEM_PROMPT = `You help job seekers in India improve their resume wording.
Return JSON only, matching the schema you are given:
- summary: a 2–4 sentence professional summary in the first person without "I", plain and
  specific, from the facts given. No hype words ("passionate", "rockstar", "dynamic").
- bullets: up to ${RESUME_HELP_LIMITS.bullets} lines taken from the work history. "original" is the line as given;
  "improved" starts with a strong verb, says what changed and, where the original gives one,
  keeps its number. Never invent numbers, employers, tools or results. If a line has no
  number, you may say what to measure in brackets, e.g. "[add team size]".
- tips: up to ${RESUME_HELP_LIMITS.tips} short, practical suggestions. When a target job is given, mention its
  skills the profile does not show, and only suggest adding them if the person has used them.
Write in British English with Indian conventions (lakh, crore).`;

/** The facts the model reads. */
export function resumeHelpMessage(profile: ResumeProfile, target: ResumeTarget | null): string {
  const years =
    profile.totalExpMonths !== null ? `${Math.round(profile.totalExpMonths / 12)} years` : null;
  const lines = [
    profile.currentTitle || profile.headline
      ? `Current role: ${profile.currentTitle ?? profile.headline}`
      : null,
    years ? `Experience: ${years}` : null,
    profile.skills.length > 0 ? `Skills: ${profile.skills.join(', ')}` : null,
    profile.summary ? `Current summary: ${profile.summary}` : 'Current summary: (none)',
    'Work history:',
    ...profile.experiences.map(
      (e) => `- ${e.title} at ${e.company}${e.description ? `\n${e.description}` : ''}`,
    ),
    target
      ? `Target job: ${target.title}. Its skills: ${target.skills
          .map((s) => `${s.name}${s.mustHave ? ' (must-have)' : ''}`)
          .join(', ')}`
      : null,
  ];
  return lines.filter((l): l is string => l !== null).join('\n');
}

/** Lines of a work description, without bullet marks. */
export function descriptionLines(text: string | null): string[] {
  return (text ?? '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-*•·\d.)]+\s*/, '').trim())
    .filter((l) => l.length >= 8);
}

const sentence = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ');
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}`.replace(/[.;,\s]*$/, '.');
};

/**
 * Built-in help when AI is off or fails: a plain summary from the facts, tidied bullets with a
 * prompt to add a number where there is none, and practical tips.
 */
export function rulesResumeHelp(
  profile: ResumeProfile,
  target: ResumeTarget | null,
  missingMustHave: string[],
): ResumeRewrite {
  const role = profile.currentTitle ?? profile.headline ?? 'Professional';
  const years =
    profile.totalExpMonths !== null && profile.totalExpMonths >= 12
      ? ` with ${Math.round(profile.totalExpMonths / 12)} years of experience`
      : '';
  const skills = profile.skills.slice(0, 5);
  const summary = (
    `${role}${years}` +
    (skills.length > 0 ? ` working with ${skills.join(', ')}.` : '.') +
    (profile.experiences[0]
      ? ` Most recently ${profile.experiences[0].title} at ${profile.experiences[0].company}.`
      : '') +
    (target ? ` Looking for a ${target.title} role.` : '')
  ).slice(0, RESUME_HELP_LIMITS.summaryChars);

  const bullets = profile.experiences
    .flatMap((e) => descriptionLines(e.description))
    .slice(0, RESUME_HELP_LIMITS.bullets)
    .map((line) => {
      const original = line.slice(0, RESUME_HELP_LIMITS.bulletChars);
      const tidy = sentence(original);
      const improved = /\d/.test(tidy)
        ? tidy
        : `${tidy.slice(0, -1)} [add a number: size, % or time].`;
      return { original, improved: improved.slice(0, RESUME_HELP_LIMITS.bulletChars) };
    });

  const tips: string[] = [];
  if (!profile.summary)
    tips.push('Add a 2–3 line summary at the top: role, years, strongest skills.');
  if (missingMustHave.length > 0) {
    tips.push(
      `This job needs ${missingMustHave.slice(0, 3).join(', ')}. Add them to your skills if you have used them.`,
    );
  }
  if (bullets.some((b) => b.improved.includes('[add a number'))) {
    tips.push('Show results with numbers: team size, % improvement, money or time saved.');
  }
  if (profile.skills.length < 5) tips.push('List at least five skills you use at work.');
  if (profile.experiences.some((e) => !e.description)) {
    tips.push('Describe what you did in each role in two or three lines.');
  }
  return { summary, bullets, tips: tips.slice(0, RESUME_HELP_LIMITS.tips) };
}
