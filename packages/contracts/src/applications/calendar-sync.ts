import { z } from 'zod';
import { UlidSchema } from '../ids/ulid';

/** FR-PLT-08: two-way sync with a person's own Google or Microsoft calendar. */
export const CALENDAR_SYNC_PROVIDERS = ['google', 'microsoft'] as const;
export type CalendarSyncProvider = (typeof CALENDAR_SYNC_PROVIDERS)[number];

export const CALENDAR_PROVIDER_LABEL: Record<CalendarSyncProvider, string> = {
  google: 'Google Calendar',
  microsoft: 'Outlook (Microsoft 365)',
};

export interface CalendarConnectionItem {
  provider: CalendarSyncProvider;
  /** False when this install has no app credentials for the provider. */
  configured: boolean;
  connection: {
    accountEmail: string | null;
    status: 'active' | 'needs_reconnect';
    lastError: string | null;
    lastSyncedAt: string | null;
    connectedAt: string;
  } | null;
}

export const StartCalendarConnectSchema = z.object({
  /** Where to come back to; must be one of our portals. */
  returnTo: z.url().max(500),
});
export type StartCalendarConnectRequest = z.output<typeof StartCalendarConnectSchema>;

export const BusyQuerySchema = z
  .object({
    userIds: z
      .string()
      .transform((v) => v.split(',').filter(Boolean))
      .pipe(z.array(UlidSchema).min(1).max(10)),
    from: z.iso.datetime({ offset: true }),
    to: z.iso.datetime({ offset: true }),
  })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from), { path: ['to'], message: 'After from' })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= 14 * 86_400_000, {
    path: ['to'],
    message: 'Two weeks at most',
  });
export type BusyQuery = z.output<typeof BusyQuerySchema>;

export interface BusyPerson {
  userId: string;
  /** False when the person has no working calendar connection: nothing is known. */
  connected: boolean;
  busy: { start: string; end: string }[];
}

/** Whether a proposed slot overlaps any busy interval. */
export function overlapsBusy(
  slot: { start: string; end: string },
  busy: readonly { start: string; end: string }[],
): boolean {
  const s = Date.parse(slot.start);
  const e = Date.parse(slot.end);
  return busy.some((b) => Date.parse(b.start) < e && Date.parse(b.end) > s);
}
