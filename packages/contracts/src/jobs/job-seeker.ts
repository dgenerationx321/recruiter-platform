import { z } from 'zod';
import { EMPLOYMENT_TYPES, type EmploymentType, WORK_MODES, type WorkMode } from './jobs';

// ── Saved jobs, job alerts and recommendations for candidates (FR-CAN-10, FR-CAN-17) ──

export const JOB_ALERT_FREQUENCIES = ['daily', 'weekly'] as const;
export type JobAlertFrequency = (typeof JOB_ALERT_FREQUENCIES)[number];

export const JOB_SEEKER_LIMITS = { savedJobs: 200, alerts: 5, alertJobs: 10 } as const;

/** What an alert watches: a job-board search without paging or sorting. */
export const JobAlertCriteriaSchema = z
  .object({
    q: z.string().trim().max(120).default(''),
    location: z.string().trim().max(80).default(''),
    workMode: z.array(z.enum(WORK_MODES)).max(3).default([]),
    type: z.array(z.enum(EMPLOYMENT_TYPES)).max(4).default([]),
    /** Years of experience the job's range must include. */
    exp: z.number().int().min(0).max(50).nullable().default(null),
  })
  .refine((c) => c.q !== '' || c.location !== '' || c.workMode.length > 0 || c.type.length > 0, {
    path: ['q'],
    message: 'Add keywords, a location or a filter',
  });
export type JobAlertCriteria = z.output<typeof JobAlertCriteriaSchema>;

export const JobAlertRequestSchema = z.object({
  criteria: JobAlertCriteriaSchema,
  frequency: z.enum(JOB_ALERT_FREQUENCIES).default('weekly'),
});
export type JobAlertRequest = z.output<typeof JobAlertRequestSchema>;
export type JobAlertInput = z.input<typeof JobAlertRequestSchema>;

export interface JobAlert {
  id: string;
  criteria: JobAlertCriteria;
  frequency: JobAlertFrequency;
  /** "Java in Pune, remote" */
  label: string;
  lastSentAt: string | null;
  createdAt: string;
}

const WORK_WORD: Record<WorkMode, string> = {
  onsite: 'on site',
  hybrid: 'hybrid',
  remote: 'remote',
};
const TYPE_WORD: Record<EmploymentType, string> = {
  full_time: 'full time',
  contract: 'contract',
  internship: 'internship',
  part_time: 'part time',
};

/** A short name for an alert, from what it watches. */
export function alertLabel(c: JobAlertCriteria): string {
  const what = c.q || 'Jobs';
  const where = c.location ? ` in ${c.location}` : '';
  const extras = [
    ...c.workMode.map((m) => WORK_WORD[m]),
    ...c.type.map((t) => TYPE_WORD[t]),
    ...(c.exp !== null ? [`${c.exp} yrs`] : []),
  ];
  return `${what}${where}${extras.length ? `, ${extras.join(', ')}` : ''}`;
}
