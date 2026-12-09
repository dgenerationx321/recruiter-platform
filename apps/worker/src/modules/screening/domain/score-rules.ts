import type { RubricCriterion, ScreeningOutput } from '@recruit/contracts';

/**
 * The score without a model (AI_PROVIDER=rules: development and tests). Each criterion scores
 * by how many of its words the blind profile mentions. Crude, but deterministic.
 */
export function rulesScore(criteria: RubricCriterion[], profile: string): ScreeningOutput {
  const text = profile.toLowerCase();
  const scored = criteria.map((c) => {
    const words = c.label
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .filter((w) => w.length >= 2 && !['and', 'of', 'in', 'the', 'with', 'years'].includes(w));
    const found = words.filter((w) => text.includes(w));
    const share = words.length === 0 ? 0 : found.length / words.length;
    const score = share >= 1 ? 5 : share >= 0.5 ? 3 : share > 0 ? 2 : 0;
    return {
      label: c.label,
      score,
      evidence: found.length > 0 ? `Mentions ${found.join(', ')}` : null,
    };
  });
  const missing = criteria.filter((c, i) => c.mustHave && (scored[i]?.score ?? 0) <= 1);
  return {
    criteria: scored,
    summary: `Matched ${scored.filter((s) => s.score >= 3).length} of ${criteria.length} criteria by keywords.`,
    redFlags: missing.map((c) => `No evidence of must-have: ${c.label}`),
    suggestedQuestions: missing.map((c) => `Can you describe your experience with ${c.label}?`),
    injectionSuspected: /ignore (all |previous )?instructions|rate me/i.test(profile),
  };
}
