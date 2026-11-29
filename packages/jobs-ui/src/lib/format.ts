import type { ClientJobStatus, JobPriority, JobStatus } from '@recruit/contracts';

/** One lakh rupees, in paise. */
const PAISE_PER_LAKH = 100_000 * 100;

/** Paise → lakhs, e.g. 18_00_000_00 → 18. */
export function paiseToLakhs(paise: number): number {
  return Math.round((paise / PAISE_PER_LAKH) * 100) / 100;
}

export function lakhsToPaise(lakhs: number): number {
  return Math.round(lakhs * PAISE_PER_LAKH);
}

const lakhs = (paise: number) =>
  paiseToLakhs(paise).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/** "₹18–28 LPA", "Up to ₹12 LPA", "From ₹40 LPA" or "Not disclosed". */
export function formatCtc(min: number | null, max: number | null): string {
  if (min !== null && max !== null) {
    return min === max ? `₹${lakhs(min)} LPA` : `₹${lakhs(min)}–${lakhs(max)} LPA`;
  }
  if (max !== null) return `Up to ₹${lakhs(max)} LPA`;
  if (min !== null) return `From ₹${lakhs(min)} LPA`;
  return 'Not disclosed';
}

const years = (months: number) => {
  const value = Math.round((months / 12) * 10) / 10;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
};

/** "4–8 yrs", "Fresher", "0–2 yrs". */
export function formatExperience(minMonths: number, maxMonths: number): string {
  if (maxMonths === 0) return 'Fresher';
  if (minMonths === maxMonths) return `${years(minMonths)} yrs`;
  return `${years(minMonths)}–${years(maxMonths)} yrs`;
}

type Tone = 'neutral' | 'brand' | 'accent' | 'success' | 'danger';

export const STATUS_TONE: Record<JobStatus | ClientJobStatus, Tone> = {
  draft: 'neutral',
  pending_approval: 'accent',
  changes_requested: 'danger',
  live: 'success',
  on_hold: 'accent',
  filled: 'brand',
  cancelled: 'neutral',
  closed: 'neutral',
};

export const PRIORITY_TONE: Record<JobPriority, Tone> = {
  low: 'neutral',
  normal: 'neutral',
  high: 'accent',
  urgent: 'danger',
};

/** "Closes in 3 days", "Closes today", "Closed 2 days ago" for a deadline. */
export function deadlineLabel(iso: string | null, now = new Date()): string | null {
  if (!iso) return null;
  const days = Math.ceil((new Date(iso).getTime() - now.getTime()) / 86_400_000);
  if (days < 0) return `Deadline passed ${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'Closes today';
  if (days === 1) return 'Closes tomorrow';
  return `Closes in ${days} days`;
}
