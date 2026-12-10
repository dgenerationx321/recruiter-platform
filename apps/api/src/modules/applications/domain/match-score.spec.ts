import type { ApplicationCandidate } from '@recruit/contracts';
import { scoreMatch } from './match-score';

const job = {
  minExpMonths: 48,
  maxExpMonths: 96,
  skills: [
    { name: 'Java', mustHave: true },
    { name: 'Kafka', mustHave: true },
    { name: 'Python', mustHave: false },
  ],
  locationNames: ['Pune'],
};
const card = (over: Partial<ApplicationCandidate>): ApplicationCandidate => ({
  id: 'C1',
  fullName: 'Riya',
  headline: null,
  currentTitle: null,
  currentCompany: null,
  totalExpMonths: 60,
  expectedCtcPaise: null,
  noticeDays: 30,
  location: 'Pune',
  skills: ['java', 'Python'],
  ...over,
});

describe('scoreMatch', () => {
  it('weighs must-haves, nice-to-haves, experience, location and relevance', () => {
    const r = scoreMatch(job, card({}), 1);
    // 25 (half the must-haves) + 10 + 10 + 10 + 20
    expect(r.score).toBe(75);
    expect(r.missing).toEqual(['Kafka']);
    expect(r.reasons).toEqual([
      '1 of 2 must-have skills: Java',
      'Also knows Python',
      '5 yrs experience, in the asked range',
      'Based in Pune',
      '30-day notice',
    ]);
  });

  it('gives half credit just outside the experience band and none far from it', () => {
    expect(scoreMatch(job, card({ totalExpMonths: 40 }), 0).reasons).toContain(
      '3.3 yrs experience, close to the asked range',
    );
    expect(
      scoreMatch(job, card({ totalExpMonths: 12, location: 'Delhi', skills: [] }), 0).score,
    ).toBe(0);
  });
});
