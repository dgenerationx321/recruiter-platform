import { SearchCandidatesRequestSchema } from '@recruit/contracts';
import { booleanKeywords, candidateSearchBody } from './search-query';

describe('booleanKeywords', () => {
  it('turns AND, OR and NOT into query-string operators', () => {
    expect(booleanKeywords('java AND (spring OR hibernate) NOT angular')).toBe(
      'java (spring | hibernate) -angular',
    );
    expect(booleanKeywords('"data engineer" NOT (sales OR marketing)')).toBe(
      '"data engineer" -(sales | marketing)',
    );
  });

  it('escapes stray operator characters and keeps prefix searches', () => {
    expect(booleanKeywords('c++ -x java*')).toBe(String.raw`c\+\+ \-x java*`);
    expect(booleanKeywords('  ')).toBe('');
    expect(booleanKeywords('"unclosed phrase')).toBe('"unclosed phrase"');
  });
});

describe('candidateSearchBody', () => {
  const now = new Date('2026-11-30T00:00:00.000Z');

  it('filters by skills, experience, CTC, notice, location and activity', () => {
    const request = SearchCandidatesRequestSchema.parse({
      keywords: 'java',
      skillIds: ['1', '2'],
      minExpYears: 3,
      maxExpYears: 5.5,
      maxCurrentCtcLakhs: 20,
      maxNoticeDays: 30,
      activeWithinDays: 30,
    });
    const body = candidateSearchBody(request, { cityIds: ['9'], stateNames: ['Maharashtra'] }, now);
    expect(body.query.bool.filter).toEqual([
      { term: { skillIds: '1' } },
      { term: { skillIds: '2' } },
      { range: { totalExpMonths: { gte: 36, lte: 66 } } },
      { range: { currentCtcPaise: { lte: 200_000_000 } } },
      { range: { noticeDays: { lte: 30 } } },
      {
        bool: {
          should: [{ terms: { locationIds: ['9'] } }, { terms: { states: ['Maharashtra'] } }],
          minimum_should_match: 1,
        },
      },
      { range: { lastActiveAt: { gte: '2026-10-31T00:00:00.000Z' } } },
    ]);
    expect(body.sort[0]).toEqual({ _score: { order: 'desc' } });
    expect(body).toHaveProperty('highlight');
  });

  it('sorts by recent activity without keywords and pages from the request', () => {
    const request = SearchCandidatesRequestSchema.parse({
      skillIds: ['1', '2'],
      skillMatch: 'any',
      page: 3,
      pageSize: 10,
    });
    const body = candidateSearchBody(request, { cityIds: [], stateNames: [] }, now);
    expect(body.query.bool.must).toEqual([]);
    expect(body.query.bool.filter).toEqual([{ terms: { skillIds: ['1', '2'] } }]);
    expect(body.sort[0]).toEqual({ updatedAt: { order: 'desc' } });
    expect(body).toMatchObject({ from: 20, size: 10 });
    expect(body).not.toHaveProperty('highlight');
  });
});
