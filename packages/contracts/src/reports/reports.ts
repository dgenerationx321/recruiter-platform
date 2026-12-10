import { z } from 'zod';
import type { ApplicationStage } from '../applications/applications';
import type { PersonRef } from '../organizations/organizations';

// ── Reports and dashboards (FR-REC-01, FR-REC-19, FR-CLI-12; docs/prd.md §7) ──

/** First submission within this many hours of a job going live, and client feedback likewise. */
export const SLA_HOURS = { firstSubmission: 48, clientDecision: 48 } as const;

const isoDate = z.iso.date();

/** A date range in IST days; defaults to the last 30 days. */
export const ReportRangeSchema = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
    jobId: z.string().length(26).optional(),
  })
  .refine((r) => !r.from || !r.to || r.from <= r.to, { path: ['to'], message: 'End after start' });
export type ReportRange = z.output<typeof ReportRangeSchema>;

export interface ReportPeriod {
  from: string;
  to: string;
}

/** Report 1: how many applications reached each stage, with the drop-off from the one before. */
export interface FunnelReport {
  period: ReportPeriod;
  steps: { stage: ApplicationStage; label: string; count: number; dropOffPct: number | null }[];
  total: number;
}

/** Report 3: what each recruiter did in the period. */
export interface RecruiterProductivityRow {
  recruiter: PersonRef;
  calls: number;
  added: number;
  submitted: number;
  interviews: number;
  offers: number;
  hires: number;
}
export interface ProductivityReport {
  period: ReportPeriod;
  rows: RecruiterProductivityRow[];
}

/** Report 10: work that is past its SLA now. */
export interface SlaReport {
  /** Live jobs with no submission yet, past the first-submission SLA. */
  noFirstSubmission: {
    jobId: string;
    title: string;
    clientName: string;
    liveSince: string;
    hoursOver: number;
  }[];
  /** Profiles the client has not decided on, past the decision SLA. */
  clientDecisionsPending: {
    submissionId: string;
    applicationId: string;
    jobId: string;
    jobTitle: string;
    clientName: string;
    candidateName: string | null;
    submittedAt: string;
    hoursWaiting: number;
  }[];
}

/** Report 8: offers and joining in the period. */
export interface OfferReport {
  period: ReportPeriod;
  made: number;
  accepted: number;
  declined: number;
  revoked: number;
  joined: number;
  noShows: number;
  /** Accepted of those answered (accepted + declined). */
  acceptancePct: number | null;
  /** Joined of those whose joining was recorded. */
  joiningPct: number | null;
  dropReasons: { reason: string; count: number }[];
}

/** Report 11: open jobs by age, and those without a single submission. */
export interface JobAgeingReport {
  buckets: { label: string; minDays: number; maxDays: number | null; count: number }[];
  withoutSubmissions: number;
  open: number;
}

/** FR-REC-01: the recruiter's home. */
export interface InternalDashboard {
  myJobs: {
    id: string;
    title: string;
    clientName: string;
    active: number;
    submitted: number;
    /** Live past the first-submission SLA with nothing submitted. */
    slaBreached: boolean;
  }[];
  tasks: { dueToday: number; overdue: number };
  followUpsDue: number;
  submittedThisWeek: number;
  qcWaiting: number | null;
  interviewsThisWeek: number;
}

/** FR-CLI-12: the client's home. */
export interface ClientDashboard {
  openJobs: number;
  awaitingReview: number;
  interviewsThisWeek: number;
  hires: number;
  /** Their own funnel from submission onwards, across open jobs. */
  funnel: { label: string; count: number }[];
}
