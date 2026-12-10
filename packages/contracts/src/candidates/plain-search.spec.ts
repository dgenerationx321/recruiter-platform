import { candidatePhrases, parsePlainSearch } from './plain-search';

describe('parsePlainSearch', () => {
  it('reads the PRD example', () => {
    const p = parsePlainSearch('Java devs in Pune, 3–5 yrs, notice under 30 days');
    expect(p.filters).toEqual({ minExpYears: 3, maxExpYears: 5, maxNoticeDays: 30 });
    expect(p.understood).toEqual(['Notice up to 30 days', '3–5 years']);
    expect(p.words).toEqual(['java', 'pune']);
  });

  it('reads budgets, minimums, months of notice and work modes', () => {
    const p = parsePlainSearch(
      'React Native engineer, 4+ years, budget 18 LPA, 2 months notice, remote or hybrid',
    );
    expect(p.filters).toEqual({
      minExpYears: 4,
      maxExpectedCtcLakhs: 18,
      maxNoticeDays: 60,
      workModes: ['remote', 'hybrid'],
    });
    expect(p.words).toEqual(['react', 'native']);
  });

  it('reads freshers and immediate joiners', () => {
    const p = parsePlainSearch('freshers with python, immediate joiners, under 6 lakhs');
    expect(p.filters).toEqual({ maxExpYears: 1, maxNoticeDays: 0, maxExpectedCtcLakhs: 6 });
    expect(p.words).toEqual(['python']);
  });

  it('leaves plain keywords alone', () => {
    expect(parsePlainSearch('payments fintech Bengaluru').words).toEqual([
      'payments',
      'fintech',
      'bengaluru',
    ]);
  });
});

describe('candidatePhrases', () => {
  it('tries longer phrases first', () => {
    expect(
      candidatePhrases(['machine', 'learning', 'pune'])
        .map((p) => p.phrase)
        .slice(0, 3),
    ).toEqual(['machine learning pune', 'machine learning', 'learning pune']);
  });
});
