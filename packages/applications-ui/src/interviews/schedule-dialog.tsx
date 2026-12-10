'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  INTERVIEW_LIMITS,
  INTERVIEW_MODE_LABEL,
  INTERVIEW_MODES,
  type InterviewMode,
  type InterviewSlot,
  overlapsBusy,
  type PersonRef,
  type ScheduleInterviewInput,
  ScheduleInterviewRequestSchema,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  ChoiceRow,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Textarea,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { defaultSlotInput, istInputToIso } from './format';

const DURATIONS = [30, 45, 60, 90, 120] as const;

interface SlotRow {
  start: string;
  minutes: number;
}

/** Turns the rows into slots, or says what is wrong with them. */
function readSlots(rows: SlotRow[]): { slots: InterviewSlot[] } | { error: string } {
  const slots: InterviewSlot[] = [];
  for (const row of rows) {
    const start = istInputToIso(row.start);
    if (!start) return { error: 'Enter a date and time for each slot' };
    if (Date.parse(start) <= Date.now()) return { error: 'Pick times in the future' };
    slots.push({
      start,
      end: new Date(Date.parse(start) + row.minutes * 60_000).toISOString(),
    });
  }
  if (new Set(slots.map((s) => s.start)).size !== slots.length) {
    return { error: 'Each slot once' };
  }
  return { slots };
}

/**
 * Set up a round (title, mode, time or times to offer, where, the panel), or give an existing
 * round new times. One time fixes it; several are offered for the candidate to pick.
 */
export function ScheduleDialog({
  open,
  onOpenChange,
  mode,
  loadInterviewers,
  onSchedule,
  onReschedule,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'schedule' | 'reschedule';
  loadInterviewers?: () => Promise<PersonRef[]>;
  onSchedule?: (body: ScheduleInterviewInput) => Promise<void>;
  onReschedule?: (slots: InterviewSlot[]) => Promise<void>;
}) {
  const id = useId();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<InterviewMode>('video');
  const [rows, setRows] = useState<SlotRow[]>([{ start: defaultSlotInput(), minutes: 60 }]);
  const [link, setLink] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [panel, setPanel] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const people = useQuery({
    queryKey: ['interviewers', id],
    queryFn: () => loadInterviewers?.() ?? Promise.resolve([]),
    enabled: open && mode === 'schedule' && Boolean(loadInterviewers),
    staleTime: 60_000,
  });

  function reset() {
    setTitle('');
    setKind('video');
    setRows([{ start: defaultSlotInput(), minutes: 60 }]);
    setLink('');
    setLocation('');
    setNotes('');
    setPanel([]);
    setErrors({});
    setFailure(null);
  }

  async function submit() {
    const read = readSlots(rows);
    const next: Record<string, string> = {};
    if ('error' in read) next.slots = read.error;
    let body: ScheduleInterviewInput | null = null;
    if (mode === 'schedule' && 'slots' in read) {
      const parsed = ScheduleInterviewRequestSchema.safeParse({
        title,
        mode: kind,
        slots: read.slots,
        meetingLink: kind === 'video' ? link : '',
        location: kind === 'in_person' ? location : '',
        notes,
        interviewerIds: panel,
      });
      if (parsed.success) body = parsed.data;
      else for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
    } else if (mode === 'schedule') {
      if (title.trim().length < 2) next.title = 'Name the round';
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !('slots' in read)) return;
    setBusy(true);
    setFailure(null);
    try {
      if (mode === 'schedule' && body) await onSchedule?.(body);
      else await onReschedule?.(read.slots);
      reset();
      onOpenChange(false);
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const several = rows.length > 1;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent wide>
        <DialogHeader
          title={mode === 'schedule' ? 'Schedule an interview' : 'New time for this round'}
          description={
            several
              ? 'The candidate is asked to pick one of these times.'
              : 'One time confirms the round. Add more to let the candidate choose.'
          }
        />
        <DialogBody className="grid gap-4">
          {failure ? (
            <Alert tone="error" title="The interview was not saved">
              {failure}
            </Alert>
          ) : null}
          {mode === 'schedule' ? (
            <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
              <Field>
                <FieldLabel htmlFor={`${id}-title`}>Round</FieldLabel>
                <Input
                  id={`${id}-title`}
                  value={title}
                  maxLength={INTERVIEW_LIMITS.titleChars}
                  placeholder="e.g. Technical round"
                  onChange={(e) => setTitle(e.target.value)}
                  aria-invalid={errors.title ? true : undefined}
                />
                <FieldError>{errors.title}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor={`${id}-mode`}>How</FieldLabel>
                <Select
                  id={`${id}-mode`}
                  value={kind}
                  onChange={(e) => setKind(e.target.value as InterviewMode)}
                >
                  {INTERVIEW_MODES.map((m) => (
                    <option key={m} value={m}>
                      {INTERVIEW_MODE_LABEL[m]}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
          ) : null}

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">
              {several ? 'Times to offer (IST)' : 'Time (IST)'}
            </legend>
            {rows.map((row, i) => (
              <div key={i} className="grid grid-cols-[1fr_8rem_auto] items-center gap-2">
                <label className="sr-only" htmlFor={`${id}-slot-${i}`}>
                  Slot {i + 1} start
                </label>
                <Input
                  id={`${id}-slot-${i}`}
                  type="datetime-local"
                  value={row.start}
                  onChange={(e) =>
                    setRows((cur) =>
                      cur.map((r, j) => (j === i ? { ...r, start: e.target.value } : r)),
                    )
                  }
                  aria-invalid={errors.slots ? true : undefined}
                />
                <label className="sr-only" htmlFor={`${id}-len-${i}`}>
                  Slot {i + 1} length
                </label>
                <Select
                  id={`${id}-len-${i}`}
                  value={row.minutes}
                  onChange={(e) =>
                    setRows((cur) =>
                      cur.map((r, j) => (j === i ? { ...r, minutes: Number(e.target.value) } : r)),
                    )
                  }
                >
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>
                      {m < 60 ? `${m} min` : `${m / 60} h`.replace('1.5 h', '1½ h')}
                    </option>
                  ))}
                </Select>
                {several ? (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove slot ${i + 1}`}
                    onClick={() => setRows((cur) => cur.filter((_, j) => j !== i))}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : (
                  <span className="size-9" aria-hidden />
                )}
              </div>
            ))}
            <FieldError>{errors.slots}</FieldError>
            {rows.length < INTERVIEW_LIMITS.slots ? (
              <Button
                variant="ghost"
                size="sm"
                className="justify-self-start"
                onClick={() =>
                  setRows((cur) => [
                    ...cur,
                    { start: defaultSlotInput(cur.length + 1), minutes: cur.at(-1)?.minutes ?? 60 },
                  ])
                }
              >
                <Plus aria-hidden /> Offer another time
              </Button>
            ) : null}
          </fieldset>

          {mode === 'schedule' && kind === 'video' ? (
            <Field>
              <FieldLabel htmlFor={`${id}-link`}>Meeting link (optional)</FieldLabel>
              <Input
                id={`${id}-link`}
                type="url"
                inputMode="url"
                placeholder="https://meet.google.com/…"
                value={link}
                maxLength={INTERVIEW_LIMITS.linkChars}
                onChange={(e) => setLink(e.target.value)}
                aria-invalid={errors.meetingLink ? true : undefined}
              />
              <FieldDescription>Shared with the candidate once the time is fixed.</FieldDescription>
              <FieldError>{errors.meetingLink}</FieldError>
            </Field>
          ) : null}
          {mode === 'schedule' && kind === 'in_person' ? (
            <Field>
              <FieldLabel htmlFor={`${id}-location`}>Address</FieldLabel>
              <Input
                id={`${id}-location`}
                value={location}
                maxLength={INTERVIEW_LIMITS.locationChars}
                onChange={(e) => setLocation(e.target.value)}
                aria-invalid={errors.location ? true : undefined}
              />
              <FieldError>{errors.location}</FieldError>
            </Field>
          ) : null}

          {mode === 'schedule' && loadInterviewers ? (
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold">Interviewers</legend>
              {people.isPending ? (
                <p className="text-sm text-muted-foreground">Loading the client team…</p>
              ) : people.isError ? (
                <p className="text-sm text-destructive">{describeError(people.error)}</p>
              ) : (people.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No one from the client team can sign in yet.
                </p>
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  {(people.data ?? []).map((p) => (
                    <ChoiceRow
                      key={p.id}
                      id={`${id}-p-${p.id}`}
                      label={p.fullName ?? p.email ?? 'Team member'}
                      {...(p.fullName && p.email ? { description: p.email } : {})}
                      checked={panel.includes(p.id)}
                      disabled={
                        !panel.includes(p.id) && panel.length >= INTERVIEW_LIMITS.interviewers
                      }
                      onCheckedChange={(on) =>
                        setPanel((cur) => (on ? [...cur, p.id] : cur.filter((x) => x !== p.id)))
                      }
                    />
                  ))}
                </div>
              )}
              <FieldDescription>They see this round and record the feedback.</FieldDescription>
              <PanelClashes
                rows={rows}
                panel={panel}
                names={
                  new Map(
                    (people.data ?? []).map((p) => [p.id, p.fullName ?? p.email ?? 'Someone']),
                  )
                }
              />
            </fieldset>
          ) : null}

          {mode === 'schedule' ? (
            <Field>
              <FieldLabel htmlFor={`${id}-notes`}>Notes for the panel (optional)</FieldLabel>
              <Textarea
                id={`${id}-notes`}
                rows={2}
                maxLength={INTERVIEW_LIMITS.notesChars}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {mode === 'reschedule' ? 'Save new time' : several ? 'Offer times' : 'Schedule'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * FR-PLT-08: warns when a proposed time clashes with a panelist's own calendar. Only people who
 * connected Google or Outlook are known; for the rest nothing is said.
 */
function PanelClashes({
  rows,
  panel,
  names,
}: {
  rows: SlotRow[];
  panel: string[];
  names: Map<string, string>;
}) {
  const api = useApiClient();
  const read = readSlots(rows);
  const slots = 'slots' in read ? read.slots : [];
  const from = slots.length > 0 ? slots.map((s) => s.start).sort()[0] : undefined;
  const to =
    slots.length > 0
      ? slots
          .map((s) => s.end)
          .sort()
          .at(-1)
      : undefined;
  const busy = useQuery({
    queryKey: ['panel-busy', panel.join(','), from, to],
    queryFn: () => api.calendarConnections.busy({ userIds: panel, from: from ?? '', to: to ?? '' }),
    enabled: panel.length > 0 && Boolean(from && to),
    staleTime: 60_000,
    retry: false,
  });
  if (!busy.data) return null;
  const clashes = slots.flatMap((slot, i) =>
    busy.data
      .filter((p) => overlapsBusy(slot, p.busy))
      .map((p) => ({ slot: i + 1, name: names.get(p.userId) ?? 'Someone' })),
  );
  if (clashes.length === 0) {
    return busy.data.some((p) => p.connected) ? (
      <p className="text-sm text-success">No clashes with the panel&apos;s connected calendars.</p>
    ) : null;
  }
  return (
    <Alert tone="warning" title="Calendar clash">
      <ul className="list-disc pl-5">
        {clashes.map((c) => (
          <li key={`${c.slot}-${c.name}`}>
            {c.name} is busy at slot {c.slot}.
          </li>
        ))}
      </ul>
    </Alert>
  );
}
