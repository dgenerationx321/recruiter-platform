import type { ApplicationCandidate } from '@recruit/contracts';

export interface MatchProfile {
  minExpMonths: number | null;
  maxExpMonths: number | null;
  skills: { name: string; mustHave: boolean }[];
  locationNames: string[];
}

const norm = (s: string) => s.trim().toLowerCase();
const years = (months: number) => {
  const y = Math.round((months / 12) * 10) / 10;
  return `${Number.isInteger(y) ? y : y.toFixed(1)} yrs`;
};

/**
 * How well a candidate covers a job (FR-REC-06), with the reasons in words. Must-have skills
 * carry half the score, nice-to-haves a tenth; experience and location a tenth each; the
 * search engine's relevance (titles, resume text) the remaining fifth, relative to the best hit.
 */
export function scoreMatch(
  job: MatchProfile,
  c: ApplicationCandidate,
  relevance: number,
): { score: number; reasons: string[]; missing: string[] } {
  const has = new Set(c.skills.map(norm));
  const must = job.skills.filter((s) => s.mustHave);
  const nice = job.skills.filter((s) => !s.mustHave);
  const mustHit = must.filter((s) => has.has(norm(s.name)));
  const niceHit = nice.filter((s) => has.has(norm(s.name)));
  const reasons: string[] = [];
  let score = 0;

  if (must.length > 0) {
    score += (mustHit.length / must.length) * 50;
    if (mustHit.length > 0) {
      reasons.push(
        `${mustHit.length} of ${must.length} must-have skills: ${mustHit.map((s) => s.name).join(', ')}`,
      );
    }
  } else if (niceHit.length > 0 || nice.length === 0) {
    score += 50 * (nice.length ? niceHit.length / nice.length : 0.5);
  }
  if (nice.length > 0) {
    score += (niceHit.length / nice.length) * 10;
    if (niceHit.length > 0) reasons.push(`Also knows ${niceHit.map((s) => s.name).join(', ')}`);
  }

  const exp = c.totalExpMonths;
  if (exp !== null) {
    const min = job.minExpMonths ?? 0;
    const max = job.maxExpMonths ?? Number.POSITIVE_INFINITY;
    if (exp >= min && exp <= max) {
      score += 10;
      reasons.push(`${years(exp)} experience, in the asked range`);
    } else if (exp >= min - 12 && exp <= max + 24) {
      score += 5;
      reasons.push(`${years(exp)} experience, close to the asked range`);
    }
  }

  if (c.location && job.locationNames.some((l) => norm(l) === norm(c.location ?? ''))) {
    score += 10;
    reasons.push(`Based in ${c.location}`);
  }

  score += Math.max(0, Math.min(1, relevance)) * 20;
  if (c.noticeDays !== null && c.noticeDays <= 30) {
    reasons.push(c.noticeDays === 0 ? 'Can join immediately' : `${c.noticeDays}-day notice`);
  }

  return {
    score: Math.round(Math.min(100, score)),
    reasons,
    missing: must.filter((s) => !has.has(norm(s.name))).map((s) => s.name),
  };
}
