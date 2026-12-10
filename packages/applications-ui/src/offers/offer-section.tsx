'use client';

import { describeError, relativeTime } from '@recruit/auth-ui';
import { formatLakhs } from '@recruit/candidates-ui';
import {
  FOLLOW_UP_OUTCOME_LABEL,
  FOLLOW_UP_OUTCOMES,
  type FollowUpItem,
  type FollowUpOutcome,
  istToday,
  JOINING_STATUS_LABEL,
  type JoiningItem,
  type JoiningStatus,
  type MakeOfferInput,
  MakeOfferRequestSchema,
  OFFER_LIMITS,
  OFFER_STATUS_LABEL,
  type OfferItem,
  type OfferStatus,
  type RecordExitRequest,
  type RecordFollowUpInput,
  type RecordJoiningInput,
  type UpdateOfferInput,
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
  Input,
  Textarea,
  toast,
} from '@recruit/ui';
import { BadgeIndianRupee, CalendarCheck2, ShieldCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { ReasonDialog } from '../lib/reason-dialog';

export interface OfferActions {
  make: (body: MakeOfferInput) => Promise<void>;
  update: (offerId: string, body: UpdateOfferInput) => Promise<void>;
  recordJoining: (body: RecordJoiningInput) => Promise<void>;
  /** Ours only: leavers and post-joining check-ins. */
  exit?: (joiningId: string, body: RecordExitRequest) => Promise<void>;
  followUp?: (followUpId: string, body: RecordFollowUpInput) => Promise<void>;
}

const OFFER_TONE: Record<OfferStatus, 'brand' | 'success' | 'neutral' | 'danger'> = {
  made: 'brand',
  accepted: 'success',
  declined: 'neutral',
  revoked: 'danger',
};
const JOINING_TONE: Record<JoiningStatus, 'success' | 'neutral' | 'danger'> = {
  joined: 'success',
  no_show: 'danger',
  exited: 'neutral',
};

/** "20 Dec 2026" for an ISO date. */
export function formatDay(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${iso}T00:00:00.000Z`));
}

/** FR-CLI-10, FR-REC-17: the offer, the joining and the check-ins after it. */
export function OfferSection({
  offer,
  joining,
  canMakeOffer,
  actions,
}: {
  offer: OfferItem | null;
  joining: JoiningItem | null;
  canMakeOffer: boolean;
  actions: OfferActions;
}) {
  const [making, setMaking] = useState(false);
  if (!offer && !canMakeOffer) return null;

  return (
    <section className="grid gap-3" aria-labelledby="offer-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="offer-title" className="text-sm font-semibold">
          Offer and joining
        </h3>
        {canMakeOffer ? (
          <Button size="sm" variant="outline" onClick={() => setMaking(true)}>
            <BadgeIndianRupee aria-hidden /> Record offer
          </Button>
        ) : null}
      </div>
      {offer ? (
        <OfferCard offer={offer} actions={actions} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Record the offer once the client has made it.
        </p>
      )}
      {joining ? <JoiningCard joining={joining} actions={actions} /> : null}
      <OfferDialog
        open={making}
        onOpenChange={setMaking}
        title="Record the offer"
        onSave={async (body) => {
          await actions.make(body);
          toast.success('Offer recorded');
        }}
      />
    </section>
  );
}

function OfferCard({ offer: o, actions }: { offer: OfferItem; actions: OfferActions }) {
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState<'decline' | 'revoke' | null>(null);
  const [joining, setJoining] = useState(false);
  const [noShow, setNoShow] = useState(false);
  const can = (a: OfferItem['can']['actions'][number]) => o.can.actions.includes(a);

  async function accept() {
    setBusy(true);
    try {
      await actions.update(o.id, { action: 'accept', version: o.version });
      toast.success('Marked as accepted');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="text-lg font-semibold tabular-nums">
            {formatLakhs(o.offeredCtcPaise)}
            <span className="ml-1 text-sm font-normal text-muted-foreground">a year</span>
          </p>
          <p className="text-muted-foreground">
            Offered {formatDay(o.offerDate)}
            {o.expectedJoiningDate ? ` · joining ${formatDay(o.expectedJoiningDate)}` : ''}
          </p>
        </div>
        <Badge tone={OFFER_TONE[o.status]}>{OFFER_STATUS_LABEL[o.status]}</Badge>
      </header>
      {o.reason ? (
        <p className="text-muted-foreground">
          Reason: {o.reason.name}
          {o.notes ? ` · ${o.notes}` : ''}
        </p>
      ) : o.notes ? (
        <p className="whitespace-pre-line text-muted-foreground">{o.notes}</p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {o.createdBy?.fullName ? `Recorded by ${o.createdBy.fullName} · ` : ''}updated{' '}
        {relativeTime(o.updatedAt)}
      </p>

      {o.can.actions.length > 0 || o.can.recordJoining ? (
        <div className="flex flex-wrap gap-2 border-t pt-3">
          {o.can.recordJoining ? (
            <>
              <Button size="sm" onClick={() => setJoining(true)}>
                <CalendarCheck2 aria-hidden /> Joined
              </Button>
              <Button size="sm" variant="outline" onClick={() => setNoShow(true)}>
                Did not join
              </Button>
            </>
          ) : null}
          {can('accept') ? (
            <Button size="sm" loading={busy} onClick={() => void accept()}>
              Accepted
            </Button>
          ) : null}
          {can('decline') ? (
            <Button size="sm" variant="outline" onClick={() => setClosing('decline')}>
              Declined
            </Button>
          ) : null}
          {can('update') ? (
            <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
              Change terms
            </Button>
          ) : null}
          {can('revoke') ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive"
              onClick={() => setClosing('revoke')}
            >
              Withdraw offer
            </Button>
          ) : null}
        </div>
      ) : null}

      <OfferDialog
        open={editing}
        onOpenChange={setEditing}
        title="Change the offer"
        initial={o}
        onSave={async (body) => {
          await actions.update(o.id, {
            action: 'update',
            offeredCtcLakhs: body.offeredCtcLakhs,
            expectedJoiningDate: body.expectedJoiningDate ?? null,
            version: o.version,
          });
          toast.success('Offer updated');
        }}
      />
      <ReasonDialog
        open={closing !== null}
        onOpenChange={(v) => (v ? null : setClosing(null))}
        title={closing === 'decline' ? 'The candidate declined?' : 'Withdraw this offer?'}
        description={
          closing === 'decline'
            ? 'The application closes as the candidate’s decision.'
            : 'The application closes as the client’s decision. The candidate is told later, gently.'
        }
        category={closing === 'decline' ? 'candidate_drop' : 'client_rejection'}
        confirmLabel={closing === 'decline' ? 'Mark declined' : 'Withdraw offer'}
        withNote
        onConfirm={async (reasonId, note) => {
          if (!closing) return;
          await actions.update(o.id, {
            action: closing,
            reasonId,
            note: note ?? null,
            version: o.version,
          });
          toast.success(closing === 'decline' ? 'Marked as declined' : 'Offer withdrawn');
        }}
      />
      <JoinedDialog
        open={joining}
        onOpenChange={setJoining}
        defaultDate={o.expectedJoiningDate ?? istToday()}
        onSave={async (joinedOn) => {
          await actions.recordJoining({ outcome: 'joined', joinedOn });
          toast.success('Joining recorded; the guarantee has started');
        }}
      />
      <ReasonDialog
        open={noShow}
        onOpenChange={setNoShow}
        title="The candidate did not join?"
        description="The application closes. Tell us why so we can learn from it."
        category="candidate_drop"
        confirmLabel="Record"
        withNote
        onConfirm={async (reasonId, note) => {
          await actions.recordJoining({ outcome: 'no_show', reasonId, note: note ?? null });
          toast.success('Recorded as not joined');
        }}
      />
    </article>
  );
}

function JoiningCard({ joining: j, actions }: { joining: JoiningItem; actions: OfferActions }) {
  const [leaving, setLeaving] = useState(false);
  const [checking, setChecking] = useState<FollowUpItem | null>(null);

  return (
    <article className="grid gap-3 rounded-xl border bg-card p-4 text-sm">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="font-semibold">
            {j.joinedOn ? `Joined ${formatDay(j.joinedOn)}` : 'Did not join'}
          </p>
          {j.guaranteeEndsOn ? (
            <p className="flex items-center gap-1.5 text-muted-foreground">
              <ShieldCheck className="size-4" aria-hidden />
              Replacement guarantee until {formatDay(j.guaranteeEndsOn)} ({j.replacementDays} days)
            </p>
          ) : null}
        </div>
        <Badge tone={JOINING_TONE[j.status]}>{JOINING_STATUS_LABEL[j.status]}</Badge>
      </header>
      {j.reason ? <p className="text-muted-foreground">Reason: {j.reason.name}</p> : null}
      {j.status === 'exited' ? (
        <Alert
          tone={j.replacementDue ? 'warning' : 'info'}
          title={
            j.replacementDue
              ? `Left on ${formatDay(j.exitDate ?? '')}: a replacement is due`
              : `Left on ${formatDay(j.exitDate ?? '')}, after the guarantee`
          }
        >
          {j.exitReason}
        </Alert>
      ) : null}

      {j.followUps.length > 0 ? (
        <div className="grid gap-1.5">
          <p className="font-medium">Check-ins</p>
          <ol className="grid gap-1.5">
            {j.followUps.map((f) => (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2"
              >
                <span className="grid gap-0.5">
                  <span>
                    Day {f.day} · {formatDay(f.dueOn)}
                  </span>
                  {f.outcome ? (
                    <span className="text-xs text-muted-foreground">
                      {FOLLOW_UP_OUTCOME_LABEL[f.outcome]}
                      {f.note ? `: ${f.note}` : ''}
                      {f.doneBy?.fullName ? ` · ${f.doneBy.fullName}` : ''}
                    </span>
                  ) : null}
                </span>
                {f.outcome ? (
                  <Badge tone={f.outcome === 'settled' ? 'success' : 'accent'}>Done</Badge>
                ) : f.can.record && actions.followUp ? (
                  <Button
                    size="sm"
                    variant={f.overdue ? 'default' : 'outline'}
                    onClick={() => setChecking(f)}
                  >
                    {f.overdue ? 'Overdue: record' : 'Record'}
                  </Button>
                ) : f.overdue ? (
                  <Badge tone="danger">Overdue</Badge>
                ) : (
                  <Badge>Upcoming</Badge>
                )}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {j.can.exit && actions.exit ? (
        <div className="border-t pt-3">
          <Button size="sm" variant="ghost" onClick={() => setLeaving(true)}>
            Record that they left
          </Button>
        </div>
      ) : null}

      <ExitDialog
        open={leaving}
        onOpenChange={setLeaving}
        onSave={async (exitDate, reason) => {
          await actions.exit?.(j.id, { exitDate, reason, version: j.version });
          toast.success('Exit recorded');
        }}
      />
      <FollowUpDialog
        followUp={checking}
        onClose={() => setChecking(null)}
        onSave={async (body) => {
          if (!checking) return;
          await actions.followUp?.(checking.id, body);
          toast.success(`Day ${checking.day} check-in recorded`);
        }}
      />
    </article>
  );
}

function useSave() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<void>, done: () => void) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      done();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, run, setError };
}

function OfferDialog({
  open,
  onOpenChange,
  title,
  initial,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial?: OfferItem;
  onSave: (body: {
    offeredCtcLakhs: number;
    offerDate: string;
    expectedJoiningDate: string | null;
    notes: string | null;
  }) => Promise<void>;
}) {
  const id = useId();
  const [ctc, setCtc] = useState(initial ? String(initial.offeredCtcPaise / 10_000_000) : '');
  const [offerDate, setOfferDate] = useState(initial?.offerDate ?? istToday());
  const [joining, setJoining] = useState(initial?.expectedJoiningDate ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useSave();

  function submit() {
    const parsed = MakeOfferRequestSchema.safeParse({
      offeredCtcLakhs: ctc.trim() === '' ? undefined : Number(ctc),
      offerDate,
      expectedJoiningDate: joining || null,
      notes,
    });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [
            String(i.path[0]),
            i.path[0] === 'offeredCtcLakhs' ? 'Enter the offered CTC in lakhs' : i.message,
          ]),
        ),
      );
      return;
    }
    setErrors({});
    void save.run(
      () => onSave(parsed.data),
      () => onOpenChange(false),
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title={title} description="Amounts are annual CTC in lakhs of rupees." />
        <DialogBody className="grid gap-4">
          {save.error ? (
            <Alert tone="error" title="Not saved">
              {save.error}
            </Alert>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${id}-ctc`}>Offered CTC (lakhs a year)</FieldLabel>
            <Input
              id={`${id}-ctc`}
              inputMode="decimal"
              value={ctc}
              onChange={(e) => setCtc(e.target.value)}
              aria-invalid={errors.offeredCtcLakhs ? true : undefined}
            />
            <FieldError>{errors.offeredCtcLakhs}</FieldError>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-date`}>Offer date</FieldLabel>
              <Input
                id={`${id}-date`}
                type="date"
                value={offerDate}
                disabled={Boolean(initial)}
                onChange={(e) => setOfferDate(e.target.value)}
              />
              <FieldError>{errors.offerDate}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-join`}>Expected joining (optional)</FieldLabel>
              <Input
                id={`${id}-join`}
                type="date"
                value={joining}
                min={offerDate}
                onChange={(e) => setJoining(e.target.value)}
                aria-invalid={errors.expectedJoiningDate ? true : undefined}
              />
              <FieldError>{errors.expectedJoiningDate}</FieldError>
            </Field>
          </div>
          {initial ? null : (
            <Field>
              <FieldLabel htmlFor={`${id}-notes`}>Notes (optional)</FieldLabel>
              <Textarea
                id={`${id}-notes`}
                rows={2}
                maxLength={OFFER_LIMITS.notesChars}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.busy}>
            Cancel
          </Button>
          <Button loading={save.busy} onClick={submit}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function JoinedDialog({
  open,
  onOpenChange,
  defaultDate,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultDate: string;
  onSave: (joinedOn: string) => Promise<void>;
}) {
  const id = useId();
  const [date, setDate] = useState(defaultDate);
  const save = useSave();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Record the joining"
          description="This marks the hire and starts the replacement guarantee and the check-ins."
        />
        <DialogBody className="grid gap-3">
          <Field>
            <FieldLabel htmlFor={`${id}-date`}>Joined on</FieldLabel>
            <Input
              id={`${id}-date`}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <FieldError>{save.error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.busy}>
            Cancel
          </Button>
          <Button
            loading={save.busy}
            onClick={() => {
              if (!date) {
                save.setError('Enter the joining date');
                return;
              }
              void save.run(
                () => onSave(date),
                () => onOpenChange(false),
              );
            }}
          >
            Record joining
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ExitDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (exitDate: string, reason: string) => Promise<void>;
}) {
  const id = useId();
  const [date, setDate] = useState(istToday());
  const [reason, setReason] = useState('');
  const save = useSave();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Record that the hire left"
          description="Inside the guarantee, this flags a replacement as due."
        />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-date`}>Last day</FieldLabel>
            <Input
              id={`${id}-date`}
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>Why they left</FieldLabel>
            <Textarea
              id={`${id}-reason`}
              rows={3}
              maxLength={OFFER_LIMITS.reasonChars}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <FieldError>{save.error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={save.busy}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            loading={save.busy}
            onClick={() => {
              if (reason.trim().length < 3) {
                save.setError('Say why they left');
                return;
              }
              void save.run(
                () => onSave(date, reason.trim()),
                () => {
                  setReason('');
                  onOpenChange(false);
                },
              );
            }}
          >
            Record exit
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FollowUpDialog({
  followUp,
  onClose,
  onSave,
}: {
  followUp: FollowUpItem | null;
  onClose: () => void;
  onSave: (body: RecordFollowUpInput) => Promise<void>;
}) {
  const id = useId();
  const [outcome, setOutcome] = useState<FollowUpOutcome>('settled');
  const [note, setNote] = useState('');
  const save = useSave();
  return (
    <Dialog open={followUp !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader
          title={followUp ? `Day ${followUp.day} check-in` : 'Check-in'}
          description="How is the new hire doing?"
        />
        <DialogBody className="grid gap-4">
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold">Outcome</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {FOLLOW_UP_OUTCOMES.map((o) => (
                <button
                  key={o}
                  type="button"
                  aria-pressed={outcome === o}
                  onClick={() => setOutcome(o)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition-colors hover:bg-subtle ${outcome === o ? 'border-primary/60 bg-primary-soft text-primary-soft-foreground' : ''}`}
                >
                  {FOLLOW_UP_OUTCOME_LABEL[o]}
                </button>
              ))}
            </div>
          </fieldset>
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>Note (optional)</FieldLabel>
            <Textarea
              id={`${id}-note`}
              rows={3}
              maxLength={OFFER_LIMITS.notesChars}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <FieldError>{save.error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={save.busy}>
            Cancel
          </Button>
          <Button
            loading={save.busy}
            onClick={() =>
              void save.run(
                () => onSave({ outcome, note }),
                () => {
                  setNote('');
                  setOutcome('settled');
                  onClose();
                },
              )
            }
          >
            Save check-in
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
