import {
  CANDIDATE_LIMITS,
  type CandidateProfile,
  type ResumeSuggestion,
  type UpdateCandidateProfileInput,
} from './candidates';

// ── Confirming parsed resume details (FR-CAN-02) ──
// The candidate sees what the parser read next to what is on their profile, ticks what to keep,
// and only those parts are sent as a profile update.

/** Single-value details a resume can fill, in the order they are shown. */
export const SUGGESTION_FIELDS = [
  'fullName',
  'dob',
  'headline',
  'currentTitle',
  'currentCompany',
  'totalExpMonths',
  'noticeDays',
  'currentCtcPaise',
  'expectedCtcPaise',
  'currentLocation',
  'summary',
] as const;
export type SuggestionField = (typeof SUGGESTION_FIELDS)[number];

export const SUGGESTION_FIELD_LABEL: Record<SuggestionField, string> = {
  fullName: 'Full name',
  dob: 'Date of birth',
  headline: 'Headline',
  currentTitle: 'Current title',
  currentCompany: 'Current company',
  totalExpMonths: 'Total experience',
  noticeDays: 'Notice period',
  currentCtcPaise: 'Current CTC',
  expectedCtcPaise: 'Expected CTC',
  currentLocation: 'Current city',
  summary: 'Profile summary',
};

type Profile = Pick<
  CandidateProfile,
  SuggestionField | 'skills' | 'experiences' | 'educations' | 'version'
>;
type Suggestion = Pick<
  ResumeSuggestion,
  SuggestionField | 'skills' | 'unmatchedSkills' | 'experiences' | 'educations'
>;

export interface SuggestionChange {
  field: SuggestionField;
  /** True when the profile has nothing for this yet: safe to fill, so ticked by default. */
  fillsEmpty: boolean;
}

/** What the resume would change. Details it did not find, or that match, are left out. */
export interface SuggestionDiff {
  fields: SuggestionChange[];
  /** Skills from the resume that are not on the profile yet. */
  newSkills: ResumeSuggestion['skills'];
  /** Skill names the resume mentions that are not in our skills list. */
  unmatchedSkills: string[];
  /** The resume lists jobs or education; ticking replaces what the profile has. */
  experiences: { count: number; replacesCount: number } | null;
  educations: { count: number; replacesCount: number } | null;
}

export interface SuggestionPicks {
  fields: SuggestionField[];
  skillIds: string[];
  experiences: boolean;
  educations: boolean;
}

type Value = string | number | { id: string } | null;

function value(source: Profile | Suggestion, field: SuggestionField): Value {
  return source[field];
}

function isEmpty(v: Value): boolean {
  return v === null || (typeof v === 'string' && v.trim() === '');
}

function same(a: Value, b: Value): boolean {
  if (isEmpty(a) || isEmpty(b)) return isEmpty(a) && isEmpty(b);
  if (typeof a === 'object' && typeof b === 'object') return a?.id === b?.id;
  if (typeof a === 'string' && typeof b === 'string') {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  return a === b;
}

export function suggestionDiff(profile: Profile, suggestion: Suggestion): SuggestionDiff {
  const onProfile = new Set(profile.skills.map((s) => s.id));
  return {
    fields: SUGGESTION_FIELDS.flatMap((field) => {
      const next = value(suggestion, field);
      const now = value(profile, field);
      if (isEmpty(next) || same(now, next)) return [];
      return [{ field, fillsEmpty: isEmpty(now) }];
    }),
    newSkills: suggestion.skills.filter((s) => !onProfile.has(s.id)),
    unmatchedSkills: suggestion.unmatchedSkills,
    experiences:
      suggestion.experiences.length > 0
        ? { count: suggestion.experiences.length, replacesCount: profile.experiences.length }
        : null,
    educations:
      suggestion.educations.length > 0
        ? { count: suggestion.educations.length, replacesCount: profile.educations.length }
        : null,
  };
}

/**
 * Ticked by default: anything that fills a gap, and every new skill. Details that would
 * overwrite what the candidate already wrote stay unticked until they choose them.
 */
export function defaultPicks(diff: SuggestionDiff): SuggestionPicks {
  return {
    fields: diff.fields.filter((f) => f.fillsEmpty).map((f) => f.field),
    skillIds: diff.newSkills.map((s) => s.id),
    experiences: diff.experiences !== null && diff.experiences.replacesCount === 0,
    educations: diff.educations !== null && diff.educations.replacesCount === 0,
  };
}

export function hasPicks(picks: SuggestionPicks): boolean {
  return (
    picks.fields.length > 0 || picks.skillIds.length > 0 || picks.experiences || picks.educations
  );
}

/** The profile update for what was ticked; untouched parts are left out so they stay as they are. */
export function suggestionPatch(
  profile: Profile,
  suggestion: Suggestion,
  picks: SuggestionPicks,
): UpdateCandidateProfileInput {
  const patch: UpdateCandidateProfileInput = { version: profile.version };
  const fields = new Set(picks.fields);
  if (fields.has('fullName') && suggestion.fullName) patch.fullName = suggestion.fullName;
  if (fields.has('dob')) patch.dob = suggestion.dob;
  if (fields.has('headline')) patch.headline = suggestion.headline;
  if (fields.has('currentTitle')) patch.currentTitle = suggestion.currentTitle;
  if (fields.has('currentCompany')) patch.currentCompany = suggestion.currentCompany;
  if (fields.has('totalExpMonths')) patch.totalExpMonths = suggestion.totalExpMonths;
  if (fields.has('noticeDays')) patch.noticeDays = suggestion.noticeDays;
  if (fields.has('currentCtcPaise')) patch.currentCtcPaise = suggestion.currentCtcPaise;
  if (fields.has('expectedCtcPaise')) patch.expectedCtcPaise = suggestion.expectedCtcPaise;
  if (fields.has('currentLocation')) {
    patch.currentLocationId = suggestion.currentLocation?.id ?? null;
  }
  if (fields.has('summary')) patch.summary = suggestion.summary;

  const added = suggestion.skills.filter((s) => picks.skillIds.includes(s.id));
  if (added.length > 0) {
    const kept = profile.skills.map((s) => ({ skillId: s.id, years: s.years }));
    const known = new Set(kept.map((s) => s.skillId));
    patch.skills = [
      ...kept,
      ...added.filter((s) => !known.has(s.id)).map((s) => ({ skillId: s.id, years: s.years })),
    ].slice(0, CANDIDATE_LIMITS.skills);
  }
  if (picks.experiences && suggestion.experiences.length > 0) {
    patch.experiences = suggestion.experiences.slice(0, CANDIDATE_LIMITS.experiences).map((e) => ({
      title: e.title,
      company: e.company,
      startMonth: e.startMonth,
      endMonth: e.isCurrent ? null : e.endMonth,
      isCurrent: e.isCurrent,
      description: e.description,
    }));
  }
  if (picks.educations && suggestion.educations.length > 0) {
    patch.educations = suggestion.educations.slice(0, CANDIDATE_LIMITS.educations).map((e) => ({
      qualificationId: null,
      degree: e.degree,
      institution: e.institution,
      specialization: e.specialization,
      startYear: e.startYear,
      endYear: e.endYear,
      grade: e.grade,
    }));
  }
  return patch;
}
