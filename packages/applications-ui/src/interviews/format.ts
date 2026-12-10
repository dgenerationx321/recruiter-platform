import { interviewIcs } from '@recruit/contracts';

/** Interview times are stored UTC and always shown, and entered, in IST. */
const IST_OFFSET = '+05:30';

const dayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const timeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const inputFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "Sat, 20 Dec · 11:00 am – 12:00 pm IST" */
export function istSlot(start: string, end: string | null): string {
  const s = new Date(start);
  const time = end
    ? `${timeFormat.format(s)} – ${timeFormat.format(new Date(end))}`
    : timeFormat.format(s);
  return `${dayFormat.format(s)} · ${time} IST`;
}

/** A `datetime-local` value ("2026-12-20T11:00") read as IST, to an ISO instant. */
export function istInputToIso(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const ms = Date.parse(`${value}:00${IST_OFFSET}`);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

/** An ISO instant as a `datetime-local` value in IST. */
export function isoToIstInput(iso: string): string {
  const parts = Object.fromEntries(
    inputFormat.formatToParts(new Date(iso)).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** The next whole hour tomorrow at 11:00 IST: a sensible first slot. */
export function defaultSlotInput(daysAhead = 1, hour = 11): string {
  const now = new Date(Date.now() + daysAhead * 86_400_000);
  const day = isoToIstInput(now.toISOString()).slice(0, 10);
  return `${day}T${String(hour).padStart(2, '0')}:00`;
}

/** Downloads an .ics file for one scheduled round ("Add to calendar"). */
export function downloadIcs(input: {
  id: string;
  title: string;
  start: string;
  end: string;
  location?: string | null;
  description?: string | null;
}): void {
  const ics = interviewIcs({
    uid: input.id,
    title: input.title,
    start: input.start,
    end: input.end,
    location: input.location ?? null,
    description: input.description ?? null,
  });
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'interview.ics';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
