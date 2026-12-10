import { addDays, istToday, type ReportPeriod, type ReportRange } from '@recruit/contracts';

/** The report's IST days and the UTC instants that bound them. */
export function periodOf(
  range: ReportRange,
  now = new Date(),
): {
  period: ReportPeriod;
  start: Date;
  end: Date;
} {
  const to = range.to ?? istToday(now);
  const from = range.from ?? addDays(to, -29);
  return {
    period: { from, to },
    start: new Date(`${from}T00:00:00+05:30`),
    end: new Date(`${addDays(to, 1)}T00:00:00+05:30`),
  };
}

/** Midnight IST today and the start (Monday) of this IST week, as instants. */
export function istDayBounds(now = new Date()): { dayStart: Date; dayEnd: Date; weekStart: Date } {
  const today = istToday(now);
  const dayStart = new Date(`${today}T00:00:00+05:30`);
  const weekday = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
  return {
    dayStart,
    dayEnd: new Date(dayStart.getTime() + 86_400_000),
    weekStart: new Date(dayStart.getTime() - weekday * 86_400_000),
  };
}

export const pct = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
