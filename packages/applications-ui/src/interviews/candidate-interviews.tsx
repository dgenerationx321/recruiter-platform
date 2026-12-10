'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  type CandidateInterview,
  INTERVIEW_LIMITS,
  INTERVIEW_MODE_LABEL,
  INTERVIEW_STATUS_LABEL,
  type MyApplication,
} from '@recruit/contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarClock, CalendarPlus, ExternalLink, MapPin } from 'lucide-react';
import { useId, useState } from 'react';
import { MY_APPLICATIONS_KEY } from '../lib/keys';
import { downloadIcs, istSlot } from './format';
import { STATUS_TONE } from './interview-rounds';

/** FR-CAN-13: the candidate's interview rounds on their application card. */
export function CandidateInterviews({ application: a }: { application: MyApplication }) {
  if (a.interviews.length === 0) return null;
  return (
    <section className="grid gap-2" aria-label="Interviews">
      {a.interviews.map((iv) => (
        <CandidateRound key={iv.id} interview={iv} application={a} />
      ))}
    </section>
  );
}

function CandidateRound({
  interview: iv,
  application: a,
}: {
  interview: CandidateInterview;
  application: MyApplication;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [choice, setChoice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const pickId = useId();
  const choosing = iv.status === 'proposed' && iv.can.pickSlot;

  async function confirm() {
    if (!choice) return;
    setBusy(true);
    try {
      await api.candidate.interviews.pickSlot(iv.id, { start: choice, version: iv.version });
      await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
      toast.success('Interview time confirmed');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className={`grid gap-3 rounded-xl border p-4 text-sm ${choosing ? 'border-accent/40 bg-warning-soft/50' : 'bg-subtle'}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="font-semibold">
            Interview round {iv.roundNo}: {iv.title}
          </p>
          <p className="text-muted-foreground">{INTERVIEW_MODE_LABEL[iv.mode]}</p>
        </div>
        <Badge tone={STATUS_TONE[iv.status]}>
          {iv.status === 'proposed' ? 'Pick a time' : INTERVIEW_STATUS_LABEL[iv.status]}
        </Badge>
      </header>

      {choosing ? (
        iv.slots.length === 0 ? (
          <p>The offered times have passed. Our recruiter will send new ones.</p>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-medium">Which time suits you? (IST)</legend>
            {iv.slots.map((s, i) => (
              <label
                key={s.start}
                htmlFor={`${pickId}-${i}`}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border bg-card px-3 py-2.5 transition-colors hover:bg-subtle ${choice === s.start ? 'border-primary/60 ring-2 ring-primary/20' : ''}`}
              >
                <input
                  id={`${pickId}-${i}`}
                  type="radio"
                  name={pickId}
                  className="size-4 accent-[var(--color-primary)]"
                  checked={choice === s.start}
                  onChange={() => setChoice(s.start)}
                />
                <time dateTime={s.start}>{istSlot(s.start, s.end)}</time>
              </label>
            ))}
            <Button
              size="sm"
              className="justify-self-start"
              disabled={!choice}
              loading={busy}
              onClick={() => void confirm()}
            >
              Confirm this time
            </Button>
          </fieldset>
        )
      ) : null}

      {iv.status === 'scheduled' && iv.start ? (
        <>
          <p className="flex items-center gap-2 font-medium">
            <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
            <time dateTime={iv.start}>{istSlot(iv.start, iv.end)}</time>
          </p>
          {iv.meetingLink ? (
            <a
              href={iv.meetingLink}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 justify-self-start text-primary hover:underline"
            >
              <ExternalLink className="size-3.5" aria-hidden /> Join the meeting
            </a>
          ) : null}
          {iv.location ? (
            <p className="flex items-start gap-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              {iv.location}
            </p>
          ) : null}
          {iv.rescheduleRequested ? (
            <p className="text-muted-foreground">
              You asked for another time. Our recruiter will confirm a new one.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {iv.end ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadIcs({
                    id: iv.id,
                    title: `Interview: ${a.job.title}${a.job.company ? ` at ${a.job.company}` : ''}`,
                    start: iv.start ?? '',
                    end: iv.end ?? '',
                    location: iv.location ?? iv.meetingLink,
                    description: `Round ${iv.roundNo}: ${iv.title}${iv.meetingLink ? `\nJoin: ${iv.meetingLink}` : ''}`,
                  })
                }
              >
                <CalendarPlus aria-hidden /> Add to calendar
              </Button>
            ) : null}
            {iv.can.requestReschedule ? (
              <Button size="sm" variant="ghost" onClick={() => setAsking(true)}>
                Ask for another time
              </Button>
            ) : null}
          </div>
        </>
      ) : null}

      {iv.status === 'completed' ? (
        <p className="text-muted-foreground">Done. We will tell you as soon as there is news.</p>
      ) : null}

      <RescheduleRequestDialog
        open={asking}
        onOpenChange={setAsking}
        onSend={async (note) => {
          await api.candidate.interviews.requestReschedule(iv.id, { note });
          await queryClient.invalidateQueries({ queryKey: MY_APPLICATIONS_KEY });
          toast.success('Request sent to your recruiter');
        }}
      />
    </article>
  );
}

function RescheduleRequestDialog({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSend: (note: string) => Promise<void>;
}) {
  const id = useId();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send() {
    if (note.trim().length < 5) {
      setError('Say which days or times work for you');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSend(note.trim());
      setNote('');
      onOpenChange(false);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Ask for another time"
          description="Your interview stays booked until your recruiter confirms a new time."
        />
        <DialogBody>
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>What works for you?</FieldLabel>
            <Textarea
              id={`${id}-note`}
              rows={3}
              maxLength={INTERVIEW_LIMITS.noteChars}
              placeholder="e.g. Any morning next week, or Thursday after 4 pm"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={error ? true : undefined}
            />
            <FieldDescription>You can ask once for each interview.</FieldDescription>
            <FieldError>{error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void send()}>
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
