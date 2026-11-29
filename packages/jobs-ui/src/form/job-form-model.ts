import {
  type ClientJobDetail,
  CreateClientJobRequestSchema,
  CreateInternalJobRequestSchema,
  type EmploymentType,
  type InternalJobDetail,
  type JobPriority,
  type JobVisibility,
  type QuestionType,
  type WorkMode,
} from '@recruit/contracts';
import { lakhsToPaise, paiseToLakhs } from '../lib/format';

export type JobFormMode = 'client' | 'internal';
export type AnyJobDetail = ClientJobDetail | InternalJobDetail;

export interface QuestionValues {
  prompt: string;
  type: QuestionType;
  options: string[];
  isRequired: boolean;
  isKnockout: boolean;
  /** yes_no: "yes" | "no"; number: the minimum. */
  expected: string;
  /** choice: accepted options. */
  accepted: string[];
}

/** Every input is kept as the user typed it; conversion happens once, in toPayload. */
export interface JobFormValues {
  title: string;
  client: { id: string; name: string } | null;
  employmentType: EmploymentType;
  workMode: WorkMode;
  openings: string;
  /** yyyy-mm-dd, or "" for no deadline. */
  closesOn: string;
  description: string;
  minExpYears: string;
  maxExpYears: string;
  minCtcLakhs: string;
  maxCtcLakhs: string;
  skills: { id: string; name: string; isMustHave: boolean; weight: number }[];
  locations: { id: string; name: string; hint?: string }[];
  questions: QuestionValues[];
  visibility: JobVisibility;
  priority: JobPriority;
  slaHours: string;
}

export const EMPTY_QUESTION: QuestionValues = {
  prompt: '',
  type: 'yes_no',
  options: [],
  isRequired: true,
  isKnockout: false,
  expected: 'yes',
  accepted: [],
};

const years = (months: number) => String(Math.round((months / 12) * 10) / 10);
const lakhs = (paise: number | null) => (paise === null ? '' : String(paiseToLakhs(paise)));

/** Deadlines are dates in India; store the end of that day IST. */
const closesOnToIso = (date: string) => (date ? `${date}T23:59:59+05:30` : null);
const isoToClosesOn = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(iso)) : '';

export function formDefaults(job?: AnyJobDetail): JobFormValues {
  if (!job) {
    return {
      title: '',
      client: null,
      employmentType: 'full_time',
      workMode: 'hybrid',
      openings: '1',
      closesOn: '',
      description: '',
      minExpYears: '',
      maxExpYears: '',
      minCtcLakhs: '',
      maxCtcLakhs: '',
      skills: [],
      locations: [],
      questions: [],
      visibility: 'public',
      priority: 'normal',
      slaHours: '',
    };
  }
  const internal = 'priority' in job ? job : null;
  return {
    title: job.title,
    client: job.client,
    employmentType: job.employmentType,
    workMode: job.workMode,
    openings: String(job.openings),
    closesOn: isoToClosesOn(job.closesAt),
    description: job.description,
    minExpYears: years(job.minExpMonths),
    maxExpYears: years(job.maxExpMonths),
    minCtcLakhs: lakhs(job.minCtcPaise),
    maxCtcLakhs: lakhs(job.maxCtcPaise),
    skills: job.skills.map((s) => ({ ...s })),
    locations: job.locations.map((l) => ({ ...l })),
    questions: job.questions.map((q) => ({
      prompt: q.prompt,
      type: q.type,
      options: q.options,
      isRequired: q.isRequired,
      isKnockout: q.isKnockout,
      expected:
        typeof q.expectedAnswer === 'string' ? q.expectedAnswer : q.type === 'yes_no' ? 'yes' : '',
      accepted: Array.isArray(q.expectedAnswer) ? q.expectedAnswer : [],
    })),
    visibility: job.visibility,
    priority: internal?.priority ?? 'normal',
    slaHours: internal?.slaHours ? String(internal.slaHours) : '',
  };
}

const number = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));
const optionalPaise = (value: string) => (value.trim() === '' ? null : lakhsToPaise(Number(value)));

/** The request body (create shape; updates send the same fields plus a version). */
export function toPayload(values: JobFormValues, mode: JobFormMode) {
  const base = {
    title: values.title.trim(),
    description: values.description,
    minExpMonths: Math.round(number(values.minExpYears) * 12),
    maxExpMonths: Math.round(number(values.maxExpYears) * 12),
    minCtcPaise: optionalPaise(values.minCtcLakhs),
    maxCtcPaise: optionalPaise(values.maxCtcLakhs),
    openings: number(values.openings),
    workMode: values.workMode,
    employmentType: values.employmentType,
    closesAt: closesOnToIso(values.closesOn),
    skills: values.skills.map((s) => ({
      skillId: s.id,
      isMustHave: s.isMustHave,
      weight: s.weight,
    })),
    locationIds: values.locations.map((l) => l.id),
    questions: values.questions.map((q) => ({
      prompt: q.prompt.trim(),
      type: q.type,
      ...(q.type === 'choice' ? { options: q.options } : {}),
      isRequired: q.isRequired,
      isKnockout: q.isKnockout,
      ...(q.isKnockout
        ? { expectedAnswer: q.type === 'choice' ? q.accepted : q.expected.trim() }
        : {}),
    })),
    visibility: values.visibility,
  };
  if (mode === 'client') return base;
  return {
    ...base,
    clientOrgId: values.client?.id ?? '',
    priority: values.priority,
    slaHours: values.slaHours.trim() === '' ? null : number(values.slaHours),
  };
}

/** Where an API field (or schema path) is shown in the form. */
const FIELD_FOR: Record<string, string> = {
  minExpMonths: 'minExpYears',
  maxExpMonths: 'maxExpYears',
  minCtcPaise: 'minCtcLakhs',
  maxCtcPaise: 'maxCtcLakhs',
  closesAt: 'closesOn',
  locationIds: 'locations',
  clientOrgId: 'client',
};

export function formField(path: string): string {
  const [head = '', ...rest] = path.split('.');
  // questions.2.expectedAnswer → questions.2.expected (or .accepted for choice)
  if (head === 'questions' && rest[1] === 'expectedAnswer') return `questions.${rest[0]}.expected`;
  if (head === 'skills' && rest.length > 0) return 'skills';
  return [FIELD_FOR[head] ?? head, ...rest].join('.');
}

/**
 * Checks the payload with the same schema the API uses, so most mistakes show next to the field
 * before anything is sent. Returns form-field → message.
 */
export function validate(values: JobFormValues, mode: JobFormMode): Map<string, string> {
  const errors = new Map<string, string>();
  const add = (field: string, message: string) => {
    if (!errors.has(field)) errors.set(field, message);
  };
  if (mode === 'internal' && !values.client) add('client', 'Choose the client');
  if (values.minExpYears.trim() === '') add('minExpYears', 'Enter the minimum');
  if (values.maxExpYears.trim() === '') add('maxExpYears', 'Enter the maximum');

  const schema = mode === 'client' ? CreateClientJobRequestSchema : CreateInternalJobRequestSchema;
  const parsed = schema.safeParse(toPayload(values, mode));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = formField(issue.path.join('.'));
      const choice =
        field.startsWith('questions.') &&
        field.endsWith('.expected') &&
        values.questions[Number(field.split('.')[1])]?.type === 'choice';
      add(choice ? field.replace(/expected$/, 'accepted') : field, messageFor(issue));
    }
  }
  return errors;
}

function messageFor(issue: { code: string; message: string; path: PropertyKey[] }): string {
  // Number fields left empty or typed wrong arrive as NaN; say what to do instead.
  if (issue.code === 'invalid_type' || /NaN|expected number/i.test(issue.message)) {
    return 'Enter a number';
  }
  return issue.message;
}

export const WEIGHT_LABEL: Record<number, string> = {
  1: 'Nice to have',
  2: 'Helpful',
  3: 'Important',
  4: 'Very important',
  5: 'Critical',
};
