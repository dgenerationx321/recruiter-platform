import { preScreenUserMessage, rulesPreScreenSummary } from './prescreen-summary';

const facts = {
  jobTitle: 'Credit Analyst',
  answers: [
    { prompt: 'Can you join within 30 days?', answer: 'yes', mustHave: true, passed: true },
    { prompt: 'Years in credit analysis?', answer: '2', mustHave: true, passed: false },
    { prompt: 'Anything else?', answer: '', mustHave: false, passed: null },
  ],
};

describe('pre-screen summary', () => {
  it('holds a candidate who missed a must-have, without a model', () => {
    const s = rulesPreScreenSummary(facts);
    expect(s.recommendation).toBe('hold');
    expect(s.headline).toBe('Missed 1 must-have question for Credit Analyst.');
    expect(s.concerns[0]).toContain('Answered: 2');
    expect(s.concerns).toContain('Skipped 1 optional question(s).');
  });

  it('progresses one who met every must-have', () => {
    const ok = {
      ...facts,
      answers: facts.answers.map((a) => ({ ...a, passed: a.mustHave ? true : null })),
    };
    expect(rulesPreScreenSummary(ok).recommendation).toBe('progress');
  });

  it('marks must-haves and misses for the model, with no personal details', () => {
    const msg = preScreenUserMessage(facts);
    expect(msg).toContain('Years in credit analysis? [must-have]');
    expect(msg).toContain('Missed the must-have rule.');
    expect(msg).toContain('(skipped)');
  });
});
