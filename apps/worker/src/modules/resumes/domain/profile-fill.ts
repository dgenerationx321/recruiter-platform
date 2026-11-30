import { CANDIDATE_LIMITS, lakhsToPaise, type StoredResumeParse } from '@recruit/contracts';

/** The parts of a profile the fill rule looks at. */
export interface FillTarget {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  dob: string | null;
  headline: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  totalExpMonths: number | null;
  currentCtcPaise: number | null;
  expectedCtcPaise: number | null;
  noticeDays: number | null;
  currentLocationId: string | null;
  summary: string | null;
  skillIds: string[];
  experiences: number;
  educations: number;
}

export interface FillPatch {
  columns: Partial<{
    fullName: string;
    email: string;
    phone: string;
    dob: string;
    headline: string;
    currentTitle: string;
    currentCompany: string;
    totalExpMonths: number;
    currentCtcPaise: number;
    expectedCtcPaise: number;
    noticeDays: number;
    currentLocationId: string;
    summary: string;
  }>;
  /** Skills from the resume the profile does not have yet, appended after the existing ones. */
  addSkills: { skillId: string; years: number | null }[];
  /** Set only when the profile has no work history (or education) yet. */
  experiences: StoredResumeParse['resume']['experiences'] | null;
  educations: StoredResumeParse['resume']['educations'] | null;
}

/**
 * The fill rule for resumes our team uploads: the resume fills what the profile is missing and
 * never overwrites what someone typed. Lists are filled only when empty, except skills, which
 * gain the resume's matched skills not already listed.
 */
export function fillEmptyFields(target: FillTarget, parse: StoredResumeParse): FillPatch {
  const r = parse.resume;
  const columns: FillPatch['columns'] = {};
  const offer = <K extends keyof FillPatch['columns']>(
    key: K,
    current: unknown,
    value: FillPatch['columns'][K] | null,
  ) => {
    if ((current === null || current === '') && value !== null && value !== undefined) {
      columns[key] = value;
    }
  };
  offer('fullName', target.fullName, r.fullName);
  offer('email', target.email, r.email);
  offer('phone', target.phone, r.phone);
  offer('dob', target.dob, r.dateOfBirth);
  offer('headline', target.headline, r.headline);
  offer('currentTitle', target.currentTitle, r.currentTitle);
  offer('currentCompany', target.currentCompany, r.currentCompany);
  offer('totalExpMonths', target.totalExpMonths, r.totalExperienceMonths);
  offer('currentCtcPaise', target.currentCtcPaise, lakhsToPaise(r.currentCtcLakhs));
  offer('expectedCtcPaise', target.expectedCtcPaise, lakhsToPaise(r.expectedCtcLakhs));
  offer('noticeDays', target.noticeDays, r.noticePeriodDays);
  offer('currentLocationId', target.currentLocationId, parse.currentLocationId);
  offer('summary', target.summary, r.summary);

  const years = new Map(r.skills.map((s) => [s.name.toLowerCase(), s.years]));
  const have = new Set(target.skillIds);
  const room = CANDIDATE_LIMITS.skills - have.size;
  const addSkills = parse.skillMatches
    .flatMap((m) => {
      if (!m.skillId || have.has(m.skillId)) return [];
      have.add(m.skillId);
      return [{ skillId: m.skillId, years: years.get(m.name.toLowerCase()) ?? null }];
    })
    .slice(0, Math.max(room, 0));

  return {
    columns,
    addSkills,
    experiences: target.experiences === 0 && r.experiences.length > 0 ? r.experiences : null,
    educations: target.educations === 0 && r.educations.length > 0 ? r.educations : null,
  };
}
