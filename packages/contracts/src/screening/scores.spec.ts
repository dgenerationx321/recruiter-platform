import { finalScore, rubricScore, scoreBucket, ScreeningOutputSchema } from './scores';

describe('screening scores', () => {
  it('weights criterion scores by the rubric', () => {
    expect(rubricScore([])).toBe(0);
    expect(
      rubricScore([
        { weight: 5, score: 5 },
        { weight: 1, score: 0 },
      ]),
    ).toBe(83);
    expect(rubricScore([{ weight: 3, score: 9 }])).toBe(100);
  });

  it('combines parts and shares out a missing part', () => {
    // Without semantic: 0.6 : 0.15 → 0.8 : 0.2.
    expect(finalScore({ rubric: 80, rules: 100 })).toBe(84);
    expect(finalScore({ rubric: 80, rules: 100, semantic: 40 })).toBe(73);
  });

  it('buckets at 75 and 55', () => {
    expect([75, 74, 55, 54].map((s) => scoreBucket(s))).toEqual([
      'strong',
      'possible',
      'possible',
      'weak',
    ]);
    // An admin's thresholds move the lines.
    const t = { strongThreshold: 80, possibleThreshold: 60 };
    expect([80, 79, 60, 59].map((s) => scoreBucket(s, t))).toEqual([
      'strong',
      'possible',
      'possible',
      'weak',
    ]);
  });

  it('fills defaults in the model output', () => {
    expect(
      ScreeningOutputSchema.parse({ criteria: [], summary: 'Good fit for backend work.' }),
    ).toEqual({
      criteria: [],
      summary: 'Good fit for backend work.',
      redFlags: [],
      suggestedQuestions: [],
      injectionSuspected: false,
    });
  });
});
