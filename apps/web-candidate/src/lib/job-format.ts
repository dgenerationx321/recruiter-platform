import { EMPLOYMENT_TYPE_LABEL, type PublicJobListItem, WORK_MODE_LABEL } from '@recruit/contracts';

const DAY_MS = 86_400_000;

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", "12 Nov". */
export function postedLabel(iso: string, now = new Date()): string {
  const days = Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? '' : 's'} ago`;
  }
  return new Date(iso).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
}

/** "Pune, Mumbai +2" or "Remote". */
export function placeLabel(job: Pick<PublicJobListItem, 'locations' | 'workMode'>): string {
  if (job.locations.length === 0) return WORK_MODE_LABEL[job.workMode];
  const shown = job.locations.slice(0, 2).join(', ');
  const more = job.locations.length - 2;
  return more > 0 ? `${shown} +${more}` : shown;
}

/** "Remote · Contract" (full time is the default and goes unsaid). */
export function modeLabel(job: Pick<PublicJobListItem, 'workMode' | 'employmentType'>): string {
  return [
    WORK_MODE_LABEL[job.workMode],
    job.employmentType === 'full_time' ? null : EMPLOYMENT_TYPE_LABEL[job.employmentType],
  ]
    .filter(Boolean)
    .join(' · ');
}
