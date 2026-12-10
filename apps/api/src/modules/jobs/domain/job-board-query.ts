import type { JobBoardQuery } from '@recruit/contracts';

/** Paise in one lakh rupees. */
const LAKH_PAISE = 10_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Job visibilities that appear on the board; internal jobs never do. */
export const BOARD_VISIBILITIES = ['public', 'confidential'] as const;

/**
 * What makes a job show on the public board: live, not internal, published and still open.
 * Shared by the search and the detail lookup so the two can never disagree.
 */
export function boardFilters(now: Date): object[] {
  return [
    { term: { status: 'live' } },
    { terms: { visibility: BOARD_VISIBILITIES } },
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
  ];
}

const KEYWORD_FIELDS = ['title^4', 'skills^3', 'locations', 'description'];

/** "pune" → "Pune", "tamil nadu" → "Tamil Nadu": state names are stored as keywords. */
function titleCase(text: string): string {
  return text.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}

/**
 * The search body for the `jobs` index (FR-CAN-04). Plain keywords, not recruiter boolean
 * syntax: every word must match somewhere in the title, skills, place or description. Only ids
 * come back; the rows are read from the database, which never exposes a confidential client.
 */
export function jobBoardSearchBody(q: JobBoardQuery, now: Date = new Date()) {
  const filter: object[] = boardFilters(now);

  if (q.location) {
    filter.push({
      bool: {
        should: [
          { match: { locations: { query: q.location, operator: 'and' } } },
          { term: { states: titleCase(q.location) } },
        ],
        minimum_should_match: 1,
      },
    });
  }
  if (q.exp !== null) {
    const months = Math.round(q.exp * 12);
    filter.push({ range: { minExpMonths: { lte: months } } });
    filter.push({ range: { maxExpMonths: { gte: months } } });
  }
  if (q.minSalary !== null) {
    filter.push({ range: { maxCtcPaise: { gte: Math.round(q.minSalary * LAKH_PAISE) } } });
  }
  if (q.workMode.length > 0) filter.push({ terms: { workMode: q.workMode } });
  if (q.type.length > 0) filter.push({ terms: { employmentType: q.type } });
  if (q.posted !== null) {
    filter.push({
      range: { publishedAt: { gte: new Date(now.getTime() - q.posted * DAY_MS).toISOString() } },
    });
  }

  const must = q.q
    ? [
        {
          multi_match: {
            query: q.q,
            fields: KEYWORD_FIELDS,
            type: 'cross_fields',
            operator: 'and',
          },
        },
      ]
    : [];
  const recent = [{ publishedAt: { order: 'desc' } }, { id: { order: 'desc' } }];

  return {
    query: { bool: { must, filter } },
    sort: q.q && q.sort === 'relevance' ? [{ _score: { order: 'desc' } }, ...recent] : recent,
    from: (q.page - 1) * q.pageSize,
    size: q.pageSize,
    track_total_hits: true,
    _source: false,
  };
}

/** What a candidate's profile says about the jobs to recommend (FR-CAN-17). */
export interface RecommendInput {
  skillIds: string[];
  locationIds: string[];
  expMonths: number | null;
  exclude: string[];
  size: number;
}

/**
 * Board jobs ranked by how many of the candidate's skills they ask for, their locations and an
 * experience range that fits; at least one of these must hold, freshness breaks ties.
 */
export function recommendBody(r: RecommendInput, now: Date = new Date()) {
  const should: object[] = [
    ...r.skillIds.map((id) => ({ term: { skillIds: { value: id, boost: 2 } } })),
  ];
  if (r.locationIds.length > 0) should.push({ terms: { locationIds: r.locationIds, boost: 1.5 } });
  if (r.expMonths !== null) {
    should.push({
      bool: {
        filter: [
          { range: { minExpMonths: { lte: r.expMonths } } },
          { range: { maxExpMonths: { gte: r.expMonths } } },
        ],
        boost: 1,
      },
    });
  }
  return {
    size: r.size,
    track_total_hits: false,
    _source: false,
    query: {
      bool: {
        filter: boardFilters(now),
        should,
        minimum_should_match: should.length > 0 ? 1 : 0,
        ...(r.exclude.length > 0 ? { must_not: [{ ids: { values: r.exclude } }] } : {}),
      },
    },
    sort: [{ _score: 'desc' }, { publishedAt: 'desc' }],
  };
}
