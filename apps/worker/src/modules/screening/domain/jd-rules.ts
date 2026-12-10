import { type GeneratedJd, type JdDraftRequest, WORK_MODE_PHRASE } from '@recruit/contracts';

const experience = (input: JdDraftRequest): string | null => {
  const { minExpYears: min, maxExpYears: max } = input;
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${min}–${max} years of relevant experience`;
  return min !== null ? `${min}+ years of relevant experience` : `Up to ${max} years of experience`;
};

/**
 * A plain template JD from the facts given, used when no AI provider is configured (development,
 * tests) or the model could not produce a valid draft.
 */
export function rulesJd(input: JdDraftRequest): GeneratedJd {
  const skills = input.skills.length > 0 ? input.skills : [input.title];
  const where = [
    input.location ? `in ${input.location}` : null,
    input.workMode ? `(${WORK_MODE_PHRASE[input.workMode]})` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const level = input.seniority ? `${input.seniority} ` : '';
  const exp = experience(input);
  return {
    summary: `We are hiring a ${level}${input.title}${where ? ` ${where}` : ''}. You will own work in ${skills
      .slice(0, 3)
      .join(', ')} end to end, with a team that values clear thinking and steady delivery.`,
    responsibilities: [
      `Design, build and maintain work in ${skills.slice(0, 3).join(', ')}`,
      'Turn requirements into well-scoped, tested deliverables',
      'Review work with peers and raise the bar on quality',
      'Work closely with product and business teams on priorities',
      'Document decisions and help teammates get unblocked',
    ],
    mustHave: [
      ...(exp ? [exp] : []),
      ...skills.slice(0, 4).map((s) => `Hands-on experience with ${s}`),
      'Clear written and spoken communication',
    ].slice(0, 7),
    niceToHave: skills.slice(4, 8).map((s) => `Exposure to ${s}`),
    skills: skills.map((name, i) => ({ name, mustHave: i < 4 })),
  };
}
