import { JobBoardQuerySchema } from '@recruit/contracts';
import { jobBoardSearchBody } from './job-board-query';

const now = new Date('2026-12-10T00:00:00.000Z');

describe('jobBoardSearchBody', () => {
  it('shows only live, open, non-internal jobs, newest first', () => {
    const body = jobBoardSearchBody(JobBoardQuerySchema.parse({}), now);
    expect(body.query.bool.must).toEqual([]);
    expect(body.query.bool.filter).toEqual([
      { term: { status: 'live' } },
      { terms: { visibility: ['public', 'confidential'] } },
      { exists: { field: 'publishedAt' } },
      {
        bool: {
          should: [
            { bool: { must_not: { exists: { field: 'closesAt' } } } },
            { range: { closesAt: { gt: now.toISOString() } } },
          ],
          minimum_should_match: 1,
        },
      },
    ]);
    expect(body.sort).toEqual([{ publishedAt: { order: 'desc' } }, { id: { order: 'desc' } }]);
    expect(body).toMatchObject({ from: 0, size: 20, _source: false });
  });

  it('turns each filter into a query clause', () => {
    const body = jobBoardSearchBody(
      JobBoardQuerySchema.parse({
        q: 'java developer',
        location: 'tamil nadu',
        exp: '4.5',
        minSalary: '12',
        workMode: 'remote',
        type: 'full_time,contract',
        posted: '7',
        page: '2',
      }),
      now,
    );
    expect(body.query.bool.must).toEqual([
      {
        multi_match: {
          query: 'java developer',
          fields: ['title^4', 'skills^3', 'locations', 'description'],
          type: 'cross_fields',
          operator: 'and',
        },
      },
    ]);
    expect(body.query.bool.filter.slice(4)).toEqual([
      {
        bool: {
          should: [
            { match: { locations: { query: 'tamil nadu', operator: 'and' } } },
            { term: { states: 'Tamil Nadu' } },
          ],
          minimum_should_match: 1,
        },
      },
      { range: { minExpMonths: { lte: 54 } } },
      { range: { maxExpMonths: { gte: 54 } } },
      { range: { maxCtcPaise: { gte: 120_000_000 } } },
      { terms: { workMode: ['remote'] } },
      { terms: { employmentType: ['full_time', 'contract'] } },
      { range: { publishedAt: { gte: '2026-12-03T00:00:00.000Z' } } },
    ]);
    expect(body.sort[0]).toEqual({ _score: { order: 'desc' } });
    expect(body.from).toBe(20);
  });
});
