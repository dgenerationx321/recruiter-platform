import {
  type CandidateProfile,
  CreateCandidateRequestSchema,
  type InternalCandidateDetail,
  UpdateCandidateProfileRequestSchema,
  UpdateCandidateRequestSchema,
  type WorkMode,
} from '@recruit/contracts';
import { lakhsToPaise, paiseToLakhs } from '@recruit/jobs-ui';

/** create: email or phone needed. replace: optional new values. none: not editable here. */
export type ContactMode = 'create' | 'replace' | 'none';

export interface Picked {
  id: string;
  name: string;
}

export interface ExperienceValues {
  title: string;
  company: string;
  /** yyyy-mm from <input type="month">, or "". */
  startMonth: string;
  endMonth: string;
  isCurrent: boolean;
  description: string;
}

export interface EducationValues {
  degree: string;
  institution: string;
  specialization: string;
  startYear: string;
  endYear: string;
  grade: string;
}

/** Every input as typed; converted once, in toProfilePayload. */
export interface ProfileFormValues {
  fullName: string;
  email: string;
  phone: string;
  dob: string;
  headline: string;
  currentTitle: string;
  currentCompany: string;
  totalExpYears: string;
  noticeDays: string;
  currentCtcLakhs: string;
  expectedCtcLakhs: string;
  currentLocation: Picked | null;
  preferredLocations: Picked[];
  workModes: WorkMode[];
  skills: (Picked & { years: string })[];
  experiences: ExperienceValues[];
  educations: EducationValues[];
  summary: string;
}

export const EMPTY_EXPERIENCE: ExperienceValues = {
  title: '',
  company: '',
  startMonth: '',
  endMonth: '',
  isCurrent: false,
  description: '',
};

export const EMPTY_EDUCATION: EducationValues = {
  degree: '',
  institution: '',
  specialization: '',
  startYear: '',
  endYear: '',
  grade: '',
};

type AnyProfile = InternalCandidateDetail | CandidateProfile;

const str = (v: string | number | null | undefined) =>
  v === null || v === undefined ? '' : String(v);
const lakhs = (paise: number | null) => (paise === null ? '' : String(paiseToLakhs(paise)));

export function profileDefaults(p?: AnyProfile): ProfileFormValues {
  return {
    fullName: p?.fullName ?? '',
    email: '',
    phone: '',
    dob: p?.dob ?? '',
    headline: p?.headline ?? '',
    currentTitle: p?.currentTitle ?? '',
    currentCompany: p?.currentCompany ?? '',
    totalExpYears:
      p?.totalExpMonths != null ? String(Math.round((p.totalExpMonths / 12) * 10) / 10) : '',
    noticeDays: str(p?.noticeDays),
    currentCtcLakhs: lakhs(p?.currentCtcPaise ?? null),
    expectedCtcLakhs: lakhs(p?.expectedCtcPaise ?? null),
    currentLocation: p?.currentLocation
      ? { id: p.currentLocation.id, name: p.currentLocation.name }
      : null,
    preferredLocations: (p?.preferredLocations ?? []).map((l) => ({ id: l.id, name: l.name })),
    workModes: p?.workModes ?? [],
    skills: (p?.skills ?? []).map((s) => ({ id: s.id, name: s.name, years: str(s.years) })),
    experiences: (p?.experiences ?? []).map((e) => ({
      title: e.title,
      company: e.company,
      startMonth: e.startMonth ?? '',
      endMonth: e.endMonth ?? '',
      isCurrent: e.isCurrent,
      description: e.description ?? '',
    })),
    educations: (p?.educations ?? []).map((e) => ({
      degree: e.degree,
      institution: e.institution ?? '',
      specialization: e.specialization ?? '',
      startYear: str(e.startYear),
      endYear: str(e.endYear),
      grade: e.grade ?? '',
    })),
    summary: p?.summary ?? '',
  };
}

const text = (v: string) => (v.trim() === '' ? null : v.trim());
/** NaN for something that is not a number, so the schema reports it next to the field. */
const num = (v: string) => (v.trim() === '' ? null : Number(v));
const int = (v: string) => {
  const n = num(v);
  return n === null ? null : Number.isFinite(n) ? Math.round(n) : Number.NaN;
};

/** The profile fields of a request, shared by create, update and the candidate's own edit. */
export function toProfilePayload(v: ProfileFormValues) {
  const exp = num(v.totalExpYears);
  const ctc = (value: string) => {
    const n = num(value);
    return n === null ? null : Number.isFinite(n) ? lakhsToPaise(n) : Number.NaN;
  };
  return {
    fullName: v.fullName.trim(),
    dob: text(v.dob),
    headline: text(v.headline),
    currentTitle: text(v.currentTitle),
    currentCompany: text(v.currentCompany),
    totalExpMonths: exp === null ? null : Number.isFinite(exp) ? Math.round(exp * 12) : Number.NaN,
    currentCtcPaise: ctc(v.currentCtcLakhs),
    expectedCtcPaise: ctc(v.expectedCtcLakhs),
    noticeDays: int(v.noticeDays),
    currentLocationId: v.currentLocation?.id ?? null,
    preferredLocationIds: v.preferredLocations.map((l) => l.id),
    workModes: v.workModes,
    summary: text(v.summary),
    skills: v.skills.map((s) => ({ skillId: s.id, years: int(s.years) })),
    experiences: v.experiences.map((e) => ({
      title: e.title.trim(),
      company: e.company.trim(),
      startMonth: text(e.startMonth),
      endMonth: e.isCurrent ? null : text(e.endMonth),
      isCurrent: e.isCurrent,
      description: text(e.description),
    })),
    educations: v.educations.map((e) => ({
      qualificationId: null,
      degree: e.degree.trim(),
      institution: text(e.institution),
      specialization: text(e.specialization),
      startYear: int(e.startYear),
      endYear: int(e.endYear),
      grade: text(e.grade),
    })),
  };
}

/** Contact fields for the request, by mode. Blank "replace" fields keep what is on file. */
export function toContactPayload(v: ProfileFormValues, mode: ContactMode) {
  if (mode === 'none') return {};
  return {
    ...(v.email.trim() ? { email: v.email.trim() } : {}),
    ...(v.phone.trim() ? { phone: v.phone.trim() } : {}),
  };
}

/** Where an API path is shown in the form. */
const FIELD_FOR: Record<string, string> = {
  totalExpMonths: 'totalExpYears',
  currentCtcPaise: 'currentCtcLakhs',
  expectedCtcPaise: 'expectedCtcLakhs',
  currentLocationId: 'currentLocation',
  preferredLocationIds: 'preferredLocations',
};

export function profileField(path: string): string {
  const [head = '', ...rest] = path.split('.');
  if (head === 'skills') return rest[1] === 'years' ? `skills.${rest[0]}.years` : 'skills';
  return [FIELD_FOR[head] ?? head, ...rest].join('.');
}

/**
 * Checks the request with the API's own schema before sending, so mistakes show next to the
 * field. Returns form field → message.
 */
export function validateProfile(v: ProfileFormValues, mode: ContactMode): Map<string, string> {
  const errors = new Map<string, string>();
  const payload = { ...toProfilePayload(v), ...toContactPayload(v, mode) };
  const parsed =
    mode === 'create'
      ? CreateCandidateRequestSchema.safeParse(payload)
      : mode === 'replace'
        ? UpdateCandidateRequestSchema.safeParse({ ...payload, version: 1 })
        : UpdateCandidateProfileRequestSchema.safeParse({ ...payload, version: 1 });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = profileField(issue.path.join('.'));
      if (!errors.has(field)) {
        errors.set(field, issue.code === 'invalid_type' ? 'Enter a number' : issue.message);
      }
    }
  }
  return errors;
}
