/**
 * Elasticsearch index definitions shared by the worker, which writes the documents, and the API,
 * which queries them (docs/lld-schema.md §10.3). Plain objects, so this package needs no
 * Elasticsearch client; callers pass them on as `MappingTypeMapping`.
 */
export const FIELD = {
  keyword: { type: 'keyword' },
  text: { type: 'text' },
  textWithKeyword: { type: 'text', fields: { raw: { type: 'keyword', ignore_above: 256 } } },
  date: { type: 'date' },
  integer: { type: 'integer' },
  long: { type: 'long' },
} as const;

const { keyword, text, textWithKeyword, date, integer, long } = FIELD;

export interface IndexDefinition {
  /** The alias readers use; the index behind it is `<alias>_<version>`. */
  name: string;
  version: string;
  mappings: { dynamic: 'strict'; properties: Record<string, object> };
}

/** The candidate database (alias `candidates`). Email and phone are never indexed. */
export const CANDIDATES_INDEX = {
  name: 'candidates',
  version: 'v1',
  mappings: {
    dynamic: 'strict',
    properties: {
      id: keyword,
      fullName: textWithKeyword,
      headline: text,
      currentTitle: textWithKeyword,
      currentCompany: textWithKeyword,
      titles: textWithKeyword,
      employers: textWithKeyword,
      qualifications: textWithKeyword,
      totalExpMonths: integer,
      currentCtcPaise: long,
      expectedCtcPaise: long,
      noticeDays: integer,
      workModes: keyword,
      skills: textWithKeyword,
      skillIds: keyword,
      currentLocation: textWithKeyword,
      currentLocationId: keyword,
      preferredLocations: textWithKeyword,
      locationIds: keyword,
      states: keyword,
      summary: text,
      resumeText: text,
      source: keyword,
      visibility: keyword,
      profileScore: integer,
      lastActiveAt: date,
      createdAt: date,
      updatedAt: date,
    },
  },
} as const satisfies IndexDefinition;
