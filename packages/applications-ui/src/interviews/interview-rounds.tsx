'use client';

import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  INTERVIEW_LIMITS,
  INTERVIEW_MODE_LABEL,
  INTERVIEW_RECOMMENDATION_LABEL,
  INTERVIEW_STATUS_LABEL,
  type InterviewFeedbackItem,
  type InterviewItem,
  type InterviewOutcomeRequest,
  type InterviewSlot,
  type InterviewStatus,
  type PersonRef,
  type ScheduleInterviewInput,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Textarea,
  toast,
} from '@recruit/ui';
import { CalendarClock, CalendarPlus, ExternalLink, MapPin, Star, Users } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { istSlot } from './format';
import { ScheduleDialog } from './schedule-dialog';

export interface InterviewActions {
  schedule: (body: ScheduleInterviewInput) => Promise<void>;
  interviewers: () => Promise<PersonRef[]>;
  reschedule: (id: string, body: { slots: InterviewSlot[]; version: number }) => Promise<void>;
  cancel: (id: string, body: { reason: string; version: number }) => Promise<void>;
  outcome: (id: string, body: InterviewOutcomeRequest) => Promise<void>;
  pickSlot: (id: string, body: { start: string; version: number }) => Promise<void>;
}

export const STATUS_TONE: Record<
  InterviewStatus,
  'brand' | 'accent' | 'success' | 'neutral' | 'danger'
> = {
  proposed: 'accent',
  scheduled: 'brand',
  completed: 'success',
  no_show: 'danger',
  cancelled: 'neutral',
};

/**
 * FR-CLI-09, FR-REC-16: interview rounds for one application, for our team and the client.
 * What each person may do comes from the round's `can` flags.
 */
export function InterviewRounds({
  interviews,
  canSchedule,
  actions,
  feedbackHref,
  emptyHint,
}: {
  interviews: InterviewItem[];
  canSchedule: boolean;
  actions: InterviewActions;
  /** Where a panel member records their scorecard (client portal). */
  feedbackHref?: (interviewId: string) => string;
  emptyHint?: string;
}) {
  const [scheduling, setScheduling] = useState(false);

  return (
    <section className="grid gap-3" aria-labelledby="interviews-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="interviews-title" className="text-sm font-semibold">
          Interviews
        </h3>
        {canSchedule ? (
          <Button size="sm" variant="outline" onClick={() => setScheduling(true)}>
            <CalendarPlus aria-hidden /> {interviews.length > 0 ? 'Add a round' : 'Schedule'}
          </Button>
        ) : null}
      </div>
      {interviews.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyHint ?? 'No interviews yet.'}</p>
      ) : (
        <ol className="grid gap-3">
          {interviews.map((iv) => (
            <li key={iv.id}>
              <RoundCard interview={iv} actions={actions} feedbackHref={feedbackHref} />
            </li>
          ))}
        </ol>
      )}
      <ScheduleDialog
        open={scheduling}
        onOpenChange={setScheduling}
        mode="schedule"
        loadInterviewers={actions.interviewers}
        onSchedule={async (body) => {
          await actions.schedule(body);
          toast.success(
            body.slots.length > 1 ? 'Times offered to the candidate' : 'Interview scheduled',
          );
        }}
      />
    </section>
  );
}

function RoundCard({
  interview: iv,
  actions,
  feedbackHref,
}: {
  interview: InterviewItem;
  actions: InterviewActions;
  feedbackHref: ((interviewId: string) => string) | undefined;
}) {
  const [rescheduling, setRescheduling] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<void>, done: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(done);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  const closed = iv.status === 'cancelled';

  return (
    <article
      className={`grid gap-3 rounded-xl border p-4 text-sm ${closed ? 'bg-subtle opacity-80' : 'bg-card'}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="font-semibold">
            Round {iv.roundNo}: {iv.title}
          </p>
          <p className="text-muted-foreground">{INTERVIEW_MODE_LABEL[iv.mode]}</p>
        </div>
        <Badge tone={STATUS_TONE[iv.status]}>{INTERVIEW_STATUS_LABEL[iv.status]}</Badge>
      </header>

      {iv.start ? (
        <p className="flex items-center gap-2 font-medium">
          <CalendarClock className="size-4 text-muted-foreground" aria-hidden />
          <time dateTime={iv.start}>{istSlot(iv.start, iv.end)}</time>
        </p>
      ) : null}

      {iv.status === 'proposed' ? (
        <div className="grid gap-2">
          <p className="text-muted-foreground">Offered to the candidate; waiting for their pick.</p>
          <ul className="grid gap-1.5">
            {iv.slots.map((s) => (
              <li
                key={s.start}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
              >
                <time dateTime={s.start}>{istSlot(s.start, s.end)}</time>
                {iv.can.pickSlot ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === s.start}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(
                        s.start,
                        () => actions.pickSlot(iv.id, { start: s.start, version: iv.version }),
                        'Time confirmed',
                      )
                    }
                  >
                    Confirm this time
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!closed && iv.meetingLink ? (
        <a
          href={iv.meetingLink}
          target="_blank"
          rel="noreferrer noopener"
          className="inline-flex items-center gap-1.5 justify-self-start text-primary hover:underline"
        >
          <ExternalLink className="size-3.5" aria-hidden /> Meeting link
        </a>
      ) : null}
      {iv.location ? (
        <p className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {iv.location}
        </p>
      ) : null}
      {iv.interviewers.length > 0 ? (
        <p className="flex items-start gap-2">
          <Users className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {iv.interviewers.map((p) => p.fullName ?? p.email).join(', ')}
        </p>
      ) : null}
      {iv.notes ? <p className="whitespace-pre-line text-muted-foreground">{iv.notes}</p> : null}

      {iv.rescheduleRequest ? (
        <Alert
          tone="warning"
          title={`The candidate asked for another time ${relativeTime(iv.rescheduleRequest.at)}`}
        >
          “{iv.rescheduleRequest.note}”
        </Alert>
      ) : null}
      {iv.cancelReason ? (
        <p className="text-muted-foreground">Cancelled: {iv.cancelReason}</p>
      ) : null}

      {iv.feedback.length > 0 ? (
        <div className="grid gap-2 border-t pt-3">
          <p className="font-medium">Feedback</p>
          {iv.feedback.map((f) => (
            <FeedbackView key={f.id} feedback={f} />
          ))}
        </div>
      ) : null}

      {iv.can.reschedule ||
      iv.can.cancel ||
      iv.can.markOutcome ||
      (iv.can.giveFeedback && feedbackHref) ? (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {iv.can.giveFeedback && feedbackHref ? (
            <Button size="sm" asChild>
              <Link href={feedbackHref(iv.id)}>
                {iv.feedback.length > 0 ? 'Open scorecard' : 'Give feedback'}
              </Link>
            </Button>
          ) : null}
          {iv.can.markOutcome ? (
            <>
              <Button
                size="sm"
                variant="outline"
                loading={busy === 'completed'}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'completed',
                    () => actions.outcome(iv.id, { outcome: 'completed', version: iv.version }),
                    'Marked as completed',
                  )
                }
              >
                Mark completed
              </Button>
              <Button
                size="sm"
                variant="outline"
                loading={busy === 'no_show'}
                disabled={busy !== null}
                onClick={() =>
                  void run(
                    'no_show',
                    () => actions.outcome(iv.id, { outcome: 'no_show', version: iv.version }),
                    'Recorded as a no-show',
                  )
                }
              >
                No-show
              </Button>
            </>
          ) : null}
          {iv.can.reschedule ? (
            <Button size="sm" variant="outline" onClick={() => setRescheduling(true)}>
              Reschedule
            </Button>
          ) : null}
          {iv.can.cancel ? (
            <Button size="sm" variant="ghost" onClick={() => setCancelling(true)}>
              Cancel round
            </Button>
          ) : null}
        </div>
      ) : null}

      <ScheduleDialog
        open={rescheduling}
        onOpenChange={setRescheduling}
        mode="reschedule"
        onReschedule={async (slots) => {
          await actions.reschedule(iv.id, { slots, version: iv.version });
          toast.success(slots.length > 1 ? 'New times offered' : 'Interview moved');
        }}
      />
      <CancelDialog
        open={cancelling}
        onOpenChange={setCancelling}
        onConfirm={async (reason) => {
          await actions.cancel(iv.id, { reason, version: iv.version });
          toast.success('Round cancelled');
        }}
      />
    </article>
  );
}

export function Stars({ value, label }: { value: number; label?: string }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      role="img"
      aria-label={`${label ?? 'Rating'}: ${value} of 5`}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={`size-3.5 ${n <= value ? 'fill-accent text-accent' : 'text-border'}`}
        />
      ))}
    </span>
  );
}

const RECOMMENDATION_TONE = {
  strong_yes: 'success',
  yes: 'brand',
  no: 'accent',
  strong_no: 'danger',
} as const;

export function FeedbackView({ feedback: f }: { feedback: InterviewFeedbackItem }) {
  return (
    <div className="grid gap-1.5 rounded-lg bg-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{f.by?.fullName ?? f.by?.email ?? 'Interviewer'}</span>
        <span className="flex items-center gap-2">
          <Stars value={f.rating} label="Overall" />
          <Badge tone={RECOMMENDATION_TONE[f.recommendation]}>
            {INTERVIEW_RECOMMENDATION_LABEL[f.recommendation]}
          </Badge>
        </span>
      </div>
      {f.scorecard.length > 0 ? (
        <dl className="grid gap-1">
          {f.scorecard.map((c) => (
            <div key={c.criterion} className="flex flex-wrap items-center justify-between gap-x-3">
              <dt className="text-muted-foreground">{c.criterion}</dt>
              <dd className="flex items-center gap-2">
                <Stars value={c.rating} label={c.criterion} />
                {c.note ? <span className="text-xs text-muted-foreground">{c.note}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {f.comments ? <p className="whitespace-pre-line">{f.comments}</p> : null}
      <p className="text-xs text-muted-foreground">{relativeTime(f.at)}</p>
    </div>
  );
}

function CancelDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const id = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (reason.trim().length < 3) {
      setError('Say why the round is cancelled');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
      setReason('');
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
          title="Cancel this round?"
          description="The candidate and the panel are told it is off."
        />
        <DialogBody>
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
            <Textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={INTERVIEW_LIMITS.noteChars}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={error ? true : undefined}
            />
            <FieldError>{error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Keep it
          </Button>
          <Button variant="destructive" loading={busy} onClick={() => void confirm()}>
            Cancel round
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
