import type { SearchCandidatesRequest } from '@recruit/contracts';

/** Paise in one lakh rupees. */
const LAKH_PAISE = 10_000_000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Recruiter keywords to Elasticsearch `simple_query_string` syntax. AND, OR and NOT (upper case,
 * as on the job boards) become +, | and -; "quoted phrases", brackets and a trailing * pass
 * through; any other operator character is escaped so it is searched as text.
 */
export function booleanKeywords(input: string): string {
  const tokens = input.match(/"[^"]*"?|[()]|[^\s()"]+/g) ?? [];
  const out: string[] = [];
  let negate = false;
  for (const token of tokens) {
    if (token === 'AND') continue; // terms are ANDed already
    if (token === 'OR') {
      out.push('|');
      continue;
    }
    if (token === 'NOT') {
      negate = true;
      continue;
    }
    let term: string;
    if (token === '(' || token === ')') term = token;
    else if (token.startsWith('"')) {
      term = `"${token.replace(/"/g, '').replace(/[\\]/g, ' ').trim()}"`;
      if (term === '""') continue;
    } else term = escapeTerm(token);
    if (!term) continue;
    if (negate && term !== ')') {
      out.push(`-${term}`);
      negate = false;
    } else out.push(term);
  }
  return out.join(' ').replace(/\(\s/g, '(').replace(/\s\)/g, ')');
}

function escapeTerm(token: string): string {
  // Keep a trailing * (prefix search); escape the rest of the operator characters.
  const prefix = token.endsWith('*') && token.length > 1;
  const body = (prefix ? token.slice(0, -1) : token).replace(/[+|\-*~\\]/g, (c) => `\\${c}`);
  return prefix ? `${body}*` : body;
}

/** Which picked locations are states (matched on `states`) and which are cities. */
export interface LocationFilter {
  cityIds: string[];
  stateNames: string[];
}

const KEYWORD_FIELDS = [
  'fullName^3',
  'currentTitle^3',
  'skills^3',
  'titles^2',
  'headline^2',
  'currentCompany',
  'employers',
  'qualifications',
  'summary',
  'resumeText',
];

/** The search body for `candidates`, built from the request (FR-REC-05). */
export function candidateSearchBody(
  r: SearchCandidatesRequest,
  locations: LocationFilter,
  now: Date = new Date(),
) {
  const filter: object[] = [];
  const range = (field: string, gte: number | null, lte: number | null) => {
    if (gte === null && lte === null) return;
    filter.push({
      range: { [field]: { ...(gte !== null ? { gte } : {}), ...(lte !== null ? { lte } : {}) } },
    });
  };

  if (r.skillIds.length > 0) {
    if (r.skillMatch === 'any') filter.push({ terms: { skillIds: r.skillIds } });
    else for (const id of r.skillIds) filter.push({ term: { skillIds: id } });
  }
  range(
    'totalExpMonths',
    r.minExpYears === null ? null : Math.round(r.minExpYears * 12),
    r.maxExpYears === null ? null : Math.round(r.maxExpYears * 12),
  );
  range(
    'currentCtcPaise',
    r.minCurrentCtcLakhs === null ? null : Math.round(r.minCurrentCtcLakhs * LAKH_PAISE),
    r.maxCurrentCtcLakhs === null ? null : Math.round(r.maxCurrentCtcLakhs * LAKH_PAISE),
  );
  range(
    'expectedCtcPaise',
    null,
    r.maxExpectedCtcLakhs === null ? null : Math.round(r.maxExpectedCtcLakhs * LAKH_PAISE),
  );
  range('noticeDays', null, r.maxNoticeDays);
  if (locations.cityIds.length > 0 || locations.stateNames.length > 0) {
    filter.push({
      bool: {
        should: [
          ...(locations.cityIds.length > 0 ? [{ terms: { locationIds: locations.cityIds } }] : []),
          ...(locations.stateNames.length > 0 ? [{ terms: { states: locations.stateNames } }] : []),
        ],
        minimum_should_match: 1,
      },
    });
  }
  if (r.workModes.length > 0) filter.push({ terms: { workModes: r.workModes } });
  if (r.activeWithinDays !== null) {
    filter.push({
      range: {
        lastActiveAt: { gte: new Date(now.getTime() - r.activeWithinDays * DAY_MS).toISOString() },
      },
    });
  }

  const keywords = booleanKeywords(r.keywords);
  const must = keywords
    ? [
        {
          simple_query_string: {
            query: keywords,
            fields: KEYWORD_FIELDS,
            default_operator: 'and',
            flags: 'AND|OR|NOT|PHRASE|PRECEDENCE|PREFIX|WHITESPACE|ESCAPE',
          },
        },
      ]
    : [];

  const recent = [{ updatedAt: { order: 'desc' } }, { id: { order: 'asc' } }];
  const sort =
    r.sort === 'experience'
      ? [{ totalExpMonths: { order: 'desc', missing: '_last' } }, ...recent]
      : r.sort === 'relevance' && keywords
        ? [{ _score: { order: 'desc' } }, ...recent]
        : recent;

  return {
    query: {
      bool: { must, filter, must_not: [{ term: { visibility: 'hidden' } }] },
    },
    sort,
    from: (r.page - 1) * r.pageSize,
    size: r.pageSize,
    track_total_hits: 10_000,
    _source: false,
    ...(keywords
      ? {
          highlight: {
            encoder: 'html',
            pre_tags: ['<mark>'],
            post_tags: ['</mark>'],
            fields: {
              headline: { number_of_fragments: 0 },
              summary: { fragment_size: 140, number_of_fragments: 1 },
              resumeText: { fragment_size: 140, number_of_fragments: 2 },
            },
          },
        }
      : {}),
  };
}
