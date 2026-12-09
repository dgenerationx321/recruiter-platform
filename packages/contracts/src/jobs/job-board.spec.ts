import { JobBoardQuerySchema } from './job-board';

describe('JobBoardQuerySchema', () => {
  it('reads a query string and fills defaults', () => {
    expect(JobBoardQuerySchema.parse({})).toEqual({
      q: '',
      location: '',
      exp: null,
      minSalary: null,
      workMode: [],
      type: [],
      posted: null,
      sort: 'relevance',
      page: 1,
      pageSize: 20,
    });
    expect(
      JobBoardQuerySchema.parse({
        q: ' java ',
        location: 'Pune',
        exp: '4',
        minSalary: '12.5',
        workMode: ['remote', 'hybrid,remote'],
        type: 'full_time',
        posted: '7',
        sort: 'recent',
        page: '3',
      }),
    ).toMatchObject({
      q: 'java',
      location: 'Pune',
      exp: 4,
      minSalary: 12.5,
      workMode: ['remote', 'hybrid'],
      type: ['full_time'],
      posted: 7,
      sort: 'recent',
      page: 3,
    });
  });

  it('never fails on a hand-edited URL: bad values fall back', () => {
    expect(
      JobBoardQuerySchema.parse({
        exp: 'lots',
        workMode: 'moon',
        posted: '45',
        sort: 'cheapest',
        page: '-2',
        pageSize: '500',
      }),
    ).toMatchObject({
      exp: null,
      workMode: [],
      posted: null,
      sort: 'relevance',
      page: 1,
      pageSize: 20,
    });
    expect(JobBoardQuerySchema.parse({ page: '999' }).page).toBe(50);
  });
});
