import { z } from 'zod';
import type { WorkMode } from '../jobs/jobs';
import type { SearchCandidatesInput } from './search';

// ── Search in plain words (docs/prd.md §6.3 "Natural-language search", v2) ──
// "Java devs in Pune, 3–5 yrs, notice under 30 days" → the search form's filters. Rules, not a
// model: recruiters write these in a handful of patterns, and the answer must be instant.

export const PlainSearchRequestSchema = z.object({
  text: z.string().trim().min(2, 'Describe who you are looking for').max(300),
});
export type PlainSearchRequest = z.output<typeof PlainSearchRequestSchema>;

/** What the parser understood without the masters, plus the words left for skills and places. */
export interface ParsedPlainSearch {
  filters: Pick<
    SearchCandidatesInput,
    'minExpYears' | 'maxExpYears' | 'maxNoticeDays' | 'maxExpectedCtcLakhs' | 'workModes'
  >;
  /** Human-readable pieces, e.g. "3–5 years", "Notice up to 30 days". */
  understood: string[];
  /** Left-over words, in order, for skill and location matching. */
  words: string[];
}

export interface InterpretedSearch {
  /** Ready for the search form; skills and places resolved against the masters. */
  request: SearchCandidatesInput;
  chips: Array<{ kind: 'skill' | 'location' | 'filter' | 'keywords'; label: string }>;
  /** Names for the picked skills and places, for the form's chips. */
  picked: {
    skills: Array<{ id: string; name: string }>;
    locations: Array<{ id: string; name: string }>;
  };
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;
const YEARS = String.raw`(?:\+?\s*(?:yrs?|years?|yoe)\b)`;
const WORK_MODE_WORDS: Array<[RegExp, WorkMode, string]> = [
  [/\b(remote|wfh|work from home)\b/, 'remote', 'Remote'],
  [/\bhybrid\b/, 'hybrid', 'Hybrid'],
  [/\b(on-?site|in office|work from office|wfo)\b/, 'onsite', 'On-site'],
];

/** Generic words that name no skill or place. */
const FILLER = new Set(
  `a an and any are as at based but by can candidate candidates dev developer developers devs
  engineer engineers exp experience experienced expert for from good having in is looking me
  must need needed of on or people person profile profiles resource resources should show some
  someone strong the to with who want who's years yrs year`.split(/\s+/),
);

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function parsePlainSearch(input: string): ParsedPlainSearch {
  let text = ` ${input.toLowerCase().replace(/[–—]/g, '-')} `;
  const filters: ParsedPlainSearch['filters'] = {};
  const understood: string[] = [];
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (!m) return;
    fn(m);
    text = text.replace(m[0], ' ');
  };

  // Notice first, so "30 days" is not read as anything else.
  take(/\b(immediate(?:ly)?(?: joiners?)?|join(?:ing)? immediately|serving notice)\b/, (m) => {
    filters.maxNoticeDays = m[1]?.startsWith('serving') ? 30 : 0;
    understood.push(filters.maxNoticeDays === 0 ? 'Can join immediately' : 'Notice up to 30 days');
  });
  take(
    new RegExp(
      String.raw`\bnotice(?: period)?\s*(?:of\s*)?(?:under|below|less than|within|upto|up to|max|<=?|of)?\s*${NUM}\s*(days?|d|months?|m)\b`,
    ),
    (m) => {
      const days = Math.round(Number(m[1]) * (m[2]?.startsWith('m') ? 30 : 1));
      filters.maxNoticeDays = Math.min(days, 365);
      understood.push(`Notice up to ${filters.maxNoticeDays} days`);
    },
  );
  take(new RegExp(String.raw`\b${NUM}\s*(days?|months?)\s*notice\b`), (m) => {
    const days = Math.round(Number(m[1]) * (m[2]?.startsWith('m') ? 30 : 1));
    filters.maxNoticeDays = Math.min(days, 365);
    understood.push(`Notice up to ${filters.maxNoticeDays} days`);
  });

  // Pay: a budget is the most a candidate may expect.
  take(
    new RegExp(
      String.raw`\b(?:ctc|budget|salary|package)?\s*(?:under|below|less than|upto|up to|max|within)\s*(?:rs\.?|₹)?\s*${NUM}\s*(?:l|lpa|lakhs?|lacs?)\b`,
    ),
    (m) => {
      filters.maxExpectedCtcLakhs = Number(m[1]);
      understood.push(`Expects up to ₹${fmt(Number(m[1]))}L`);
    },
  );
  take(
    new RegExp(
      String.raw`\b(?:budget|ctc)\s*(?:of\s*)?(?:rs\.?|₹)?\s*${NUM}\s*(?:l|lpa|lakhs?|lacs?)\b`,
    ),
    (m) => {
      filters.maxExpectedCtcLakhs = Number(m[1]);
      understood.push(`Expects up to ₹${fmt(Number(m[1]))}L`);
    },
  );

  // Experience.
  take(/\bfreshers?\b/, () => {
    filters.maxExpYears = 1;
    understood.push('Freshers (up to 1 year)');
  });
  take(new RegExp(String.raw`\b${NUM}\s*(?:-|to)\s*${NUM}\s*${YEARS}`), (m) => {
    const [lo, hi] = [Number(m[1]), Number(m[2])].sort((a, b) => a - b) as [number, number];
    filters.minExpYears = lo;
    filters.maxExpYears = hi;
    understood.push(`${fmt(lo)}–${fmt(hi)} years`);
  });
  take(
    new RegExp(String.raw`\b(?:under|below|less than|upto|up to|max|at most)\s*${NUM}\s*${YEARS}`),
    (m) => {
      filters.maxExpYears = Number(m[1]);
      understood.push(`Up to ${fmt(Number(m[1]))} years`);
    },
  );
  take(
    new RegExp(
      String.raw`\b(?:(?:at least|min(?:imum)?|over|above|more than)\s*)?${NUM}\s*(\+)?\s*(?:yrs?|years?|yoe)\b`,
    ),
    (m) => {
      filters.minExpYears = Number(m[1]);
      understood.push(`${fmt(Number(m[1]))}+ years`);
    },
  );

  const modes: WorkMode[] = [];
  for (const [re, mode, label] of WORK_MODE_WORDS) {
    take(re, () => {
      modes.push(mode);
      understood.push(label);
    });
  }
  if (modes.length > 0) filters.workModes = modes;

  const words = text
    .split(/[\s,;/|()]+/)
    .map((w) => w.replace(/^[.:'"-]+|[.:'"-]+$/g, ''))
    .filter((w) => w.length > 0 && !FILLER.has(w));
  return { filters, understood, words };
}

/** Phrases to try against the masters: longest first, so "machine learning" beats "learning". */
export function candidatePhrases(
  words: string[],
  maxLength = 3,
): Array<{ start: number; phrase: string; length: number }> {
  const out: Array<{ start: number; phrase: string; length: number }> = [];
  for (let length = Math.min(maxLength, words.length); length >= 1; length -= 1) {
    for (let start = 0; start + length <= words.length; start += 1) {
      out.push({ start, length, phrase: words.slice(start, start + length).join(' ') });
    }
  }
  return out;
}
