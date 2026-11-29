/** What the index needs from a candidate; names are resolved before building the document. */
export interface CandidateSource {
  id: string;
  fullName: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  currentCtcPaise: bigint | null;
  expectedCtcPaise: bigint | null;
  noticeDays: number | null;
  workModes: unknown;
  summary: string | null;
  source: string;
  visibility: string;
  profileScore: number;
  lastActiveAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  version: number;
  currentLocation: { id: string; name: string; state: string | null } | null;
  preferredLocations: { id: string; name: string; state: string | null }[];
  skills: { id: string; name: string }[];
  experiences: { title: string; company: string }[];
  qualifications: string[];
  resumeText: string | null;
}

/** Resume text kept per document; enough for keyword search, small enough for the index. */
const RESUME_TEXT_CHARS = 30_000;

const EMAILS = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
/** Ten or more digits with the usual separators, e.g. +91 98765 43210 or 022-2345-6789. */
const PHONES = /\+?\d[\d\s().-]{8,}\d/g;

/** Resume text without email addresses or phone numbers, which must not reach the index. */
export function redactContacts(text: string): string {
  return text
    .replace(EMAILS, '[email]')
    .replace(PHONES, (match) => (match.replace(/\D/g, '').length >= 10 ? '[phone]' : match));
}

/** Hidden profiles (FR-CAN-16) are not searchable at all. */
export function isSearchable(candidate: CandidateSource): boolean {
  return candidate.visibility !== 'hidden';
}

/**
 * The candidates_v1 document (docs/lld-schema.md §10.3). Email and phone are never indexed, not
 * even inside the resume text: search results show masked contacts, and revealing them is a
 * logged call to the API.
 */
export function toCandidateDocument(c: CandidateSource) {
  const places = [...(c.currentLocation ? [c.currentLocation] : []), ...c.preferredLocations];
  return {
    id: c.id,
    fullName: c.fullName,
    headline: c.headline,
    currentTitle: c.currentTitle,
    currentCompany: c.currentCompany,
    titles: [...new Set(c.experiences.map((e) => e.title))],
    employers: [...new Set(c.experiences.map((e) => e.company))],
    qualifications: c.qualifications,
    totalExpMonths: c.totalExpMonths,
    currentCtcPaise: c.currentCtcPaise === null ? null : Number(c.currentCtcPaise),
    expectedCtcPaise: c.expectedCtcPaise === null ? null : Number(c.expectedCtcPaise),
    noticeDays: c.noticeDays,
    workModes: Array.isArray(c.workModes)
      ? c.workModes.filter((m): m is string => typeof m === 'string')
      : [],
    skills: c.skills.map((s) => s.name),
    skillIds: c.skills.map((s) => s.id),
    currentLocation: c.currentLocation?.name ?? null,
    currentLocationId: c.currentLocation?.id ?? null,
    preferredLocations: c.preferredLocations.map((l) => l.name),
    locationIds: [...new Set(places.map((l) => l.id))],
    states: [...new Set(places.map((l) => l.state).filter((s): s is string => Boolean(s)))],
    summary: c.summary,
    resumeText: c.resumeText ? redactContacts(c.resumeText.slice(0, RESUME_TEXT_CHARS)) : null,
    source: c.source,
    visibility: c.visibility,
    profileScore: c.profileScore,
    lastActiveAt: c.lastActiveAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

export type CandidateDocument = ReturnType<typeof toCandidateDocument>;
