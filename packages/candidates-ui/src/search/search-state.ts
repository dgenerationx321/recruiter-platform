import type { CandidateSearchSort, SearchCandidatesInput, WorkMode } from '@recruit/contracts';
import { lakhsToPaise } from '@recruit/jobs-ui';

export interface Picked {
  id: string;
  name: string;
}

/** What the search screen holds: names for the chips, numbers as typed. */
export interface SearchState {
  keywords: string;
  skills: Picked[];
  skillMatch: 'all' | 'any';
  minExp: string;
  maxExp: string;
  minCtc: string;
  maxCtc: string;
  maxExpectedCtc: string;
  maxNotice: string;
  locations: Picked[];
  workModes: WorkMode[];
  activeWithin: string;
  sort: CandidateSearchSort;
}

export const EMPTY_SEARCH: SearchState = {
  keywords: '',
  skills: [],
  skillMatch: 'all',
  minExp: '',
  maxExp: '',
  minCtc: '',
  maxCtc: '',
  maxExpectedCtc: '',
  maxNotice: '',
  locations: [],
  workModes: [],
  activeWithin: '',
  sort: 'relevance',
};

export const NOTICE_OPTIONS = [
  { value: '0', label: 'Immediate joiner' },
  { value: '15', label: 'Up to 15 days' },
  { value: '30', label: 'Up to 30 days' },
  { value: '60', label: 'Up to 60 days' },
  { value: '90', label: 'Up to 90 days' },
] as const;

export const ACTIVE_OPTIONS = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 3 months' },
  { value: '180', label: 'Last 6 months' },
  { value: '365', label: 'Last year' },
] as const;

const num = (value: string): number | null => {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The API request for a state; empty fields are left out. */
export function toRequest(s: SearchState, page: number, pageSize: number): SearchCandidatesInput {
  const active = num(s.activeWithin);
  return {
    keywords: s.keywords.trim(),
    skillIds: s.skills.map((x) => x.id),
    skillMatch: s.skillMatch,
    minExpYears: num(s.minExp),
    maxExpYears: num(s.maxExp),
    minCurrentCtcLakhs: num(s.minCtc),
    maxCurrentCtcLakhs: num(s.maxCtc),
    maxExpectedCtcLakhs: num(s.maxExpectedCtc),
    maxNoticeDays: num(s.maxNotice),
    locationIds: s.locations.map((x) => x.id),
    workModes: s.workModes,
    activeWithinDays: active as SearchCandidatesInput['activeWithinDays'],
    sort: s.sort,
    page,
    pageSize,
  };
}

/** A min above its max: shown under the field instead of sending a request that fails. */
export function rangeProblems(s: SearchState): Partial<Record<'exp' | 'ctc', string>> {
  const problems: Partial<Record<'exp' | 'ctc', string>> = {};
  const [minExp, maxExp, minCtc, maxCtc] = [s.minExp, s.maxExp, s.minCtc, s.maxCtc].map(num);
  if (minExp != null && maxExp != null && minExp > maxExp) {
    problems.exp = 'Minimum is above maximum';
  }
  if (minCtc != null && maxCtc != null && minCtc > maxCtc) {
    problems.ctc = 'Minimum is above maximum';
  }
  return problems;
}

/** How many filters (not keywords or sort) are set, for the mobile "Filters" button. */
export function activeFilterCount(s: SearchState): number {
  return [
    s.skills.length > 0,
    s.minExp !== '' || s.maxExp !== '',
    s.minCtc !== '' || s.maxCtc !== '',
    s.maxExpectedCtc !== '',
    s.maxNotice !== '',
    s.locations.length > 0,
    s.workModes.length > 0,
    s.activeWithin !== '',
  ].filter(Boolean).length;
}

/** Paise for a typed lakh amount, for display checks. */
export const lakhs = (value: string) => {
  const n = num(value);
  return n === null ? null : lakhsToPaise(n);
};

const STORAGE_KEY = 'recruit.candidate-search';

/** The last search in this tab, so "back" from a profile lands on the same results. */
export function loadSearch(): { state: SearchState; page: number } | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { state?: Partial<SearchState>; page?: number };
    return { state: { ...EMPTY_SEARCH, ...saved.state }, page: saved.page ?? 1 };
  } catch {
    return null;
  }
}

export function saveSearch(state: SearchState, page: number): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state, page }));
  } catch {
    // Private mode or storage full: the search simply is not remembered.
  }
}
