import { cleanRubric, type GeneratedRubric, type RubricCriterion } from '@recruit/contracts';

export interface RubricJob {
  title: string;
  skills: { name: string; isMustHave: boolean; weight: number }[];
  minExpMonths: number;
  maxExpMonths: number;
}

/**
 * The rubric without a model (AI_PROVIDER=rules, and the fallback shape): one criterion per job
 * skill, plus the experience range. Must-have skills stay must-haves at full weight.
 */
export function rulesRubric(job: RubricJob): GeneratedRubric {
  const criteria: RubricCriterion[] = job.skills.map((s) => ({
    label: s.name,
    description: `Hands-on work with ${s.name} shown in roles or projects.`,
    kind: 'skill',
    weight: s.isMustHave ? 5 : Math.min(5, Math.max(1, s.weight)),
    mustHave: s.isMustHave,
  }));
  if (job.maxExpMonths > 0) {
    const years = (m: number) => Math.round((m / 12) * 10) / 10;
    criteria.push({
      label: `${years(job.minExpMonths)}–${years(job.maxExpMonths)} years of relevant experience`,
      description: `Professional experience relevant to ${job.title}.`,
      kind: 'experience',
      weight: 4,
      mustHave: false,
    });
  }
  if (criteria.length === 0) {
    criteria.push({
      label: `Relevant experience for ${job.title}`,
      description: 'Work that matches the responsibilities in the job description.',
      kind: 'experience',
      weight: 4,
      mustHave: false,
    });
  }
  return { criteria: cleanRubric(criteria) };
}
