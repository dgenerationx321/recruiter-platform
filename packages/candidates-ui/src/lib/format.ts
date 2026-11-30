import { paiseToLakhs } from '@recruit/jobs-ui';

/** "6 yrs", "5.5 yrs", "8 mos", "Fresher" or "—" when unknown. */
export function formatExpMonths(months: number | null): string {
  if (months === null) return '—';
  if (months === 0) return 'Fresher';
  if (months < 12) return `${months} mo${months === 1 ? '' : 's'}`;
  const years = Math.round((months / 12) * 10) / 10;
  return `${Number.isInteger(years) ? years : years.toFixed(1)} yrs`;
}

/** "₹18 L" (annual CTC in lakhs) or "—". */
export function formatLakhs(paise: number | null): string {
  if (paise === null) return '—';
  return `₹${paiseToLakhs(paise).toLocaleString('en-IN', { maximumFractionDigits: 2 })} L`;
}

/** "Immediate", "30 days" or "—". */
export function formatNotice(days: number | null): string {
  if (days === null) return '—';
  if (days === 0) return 'Immediate';
  return `${days} days`;
}

/** "2.4 MB", "820 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** "Mar 2022" from "2022-03". */
export function formatMonth(month: string | null): string {
  if (!month) return '';
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-IN', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** The query keys this package's screens share. */
export const CANDIDATES_KEY = ['candidates'] as const;
export const candidateKey = (id: string) => [...CANDIDATES_KEY, 'detail', id] as const;
export const IMPORTS_KEY = ['candidate-imports'] as const;
