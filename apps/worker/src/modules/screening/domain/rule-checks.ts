import type { RuleCheck } from '@recruit/contracts';

export interface RuleInput {
  job: {
    minExpMonths: number;
    maxExpMonths: number;
    workMode: string;
    /** Job place names and their states. */
    places: string[];
  };
  candidate: {
    totalExpMonths: number | null;
    /** Current and preferred places, with states. */
    places: string[];
    openToRemote: boolean;
  };
  knockoutFailed: boolean;
}

/** A year of slack either side: ranges in JDs are guides, not walls. */
const EXP_SLACK_MONTHS = 12;

/**
 * Rule checks in code before the model (docs/prd.md §6.2 step 3). They flag; they never reject.
 * Unknown facts pass, so a thin profile is not punished for what it does not say.
 */
export function ruleChecks(input: RuleInput): { checks: RuleCheck[]; score: number } {
  const checks: RuleCheck[] = [];
  const { job, candidate } = input;

  if (candidate.totalExpMonths !== null && job.maxExpMonths > 0) {
    const exp = candidate.totalExpMonths;
    const passed =
      exp >= job.minExpMonths - EXP_SLACK_MONTHS && exp <= job.maxExpMonths + EXP_SLACK_MONTHS;
    const years = (m: number) => Math.round((m / 12) * 10) / 10;
    checks.push({
      key: 'experience',
      passed,
      detail: passed
        ? `${years(exp)} years is within the ${years(job.minExpMonths)}–${years(job.maxExpMonths)} year range`
        : `${years(exp)} years is outside the ${years(job.minExpMonths)}–${years(job.maxExpMonths)} year range`,
    });
  }

  if (job.workMode !== 'remote' && job.places.length > 0 && candidate.places.length > 0) {
    const wanted = new Set(job.places.map((p) => p.toLowerCase()));
    const passed = candidate.places.some((p) => wanted.has(p.toLowerCase()));
    checks.push({
      key: 'location',
      passed,
      detail: passed
        ? 'Lives in or prefers a job location'
        : `Not in or open to ${job.places.slice(0, 3).join(', ')}`,
    });
  }

  if (input.knockoutFailed) {
    checks.push({
      key: 'knockout',
      passed: false,
      detail: 'Missed a knockout screening question',
    });
  }

  const score =
    checks.length === 0
      ? 100
      : Math.round((checks.filter((c) => c.passed).length / checks.length) * 100);
  return { checks, score };
}
