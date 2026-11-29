'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import type { JobCloseOutcome, JobStatus } from '@recruit/contracts';
import {
  Alert,
  Button,
  cn,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Select,
  Textarea,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

/** A status change with an optional (or required) note: submit, approve, pause, resume… */
export function NoteDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  noteLabel = 'Note (optional)',
  noteHint,
  noteRequired = false,
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  noteLabel?: string;
  noteHint?: string;
  noteRequired?: boolean;
  destructive?: boolean;
  onConfirm: (note: string | undefined) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    if (noteRequired && note.trim().length < 5) {
      setError('Say what needs to change');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(note.trim() || undefined);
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
        <DialogHeader title={title} description={description} />
        <DialogBody>
          <Field>
            <FieldLabel htmlFor="job-note">{noteLabel}</FieldLabel>
            <Textarea
              id="job-note"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'job-note-error' : noteHint ? 'job-note-hint' : undefined}
            />
            {noteHint && !error ? (
              <FieldDescription id="job-note-hint">{noteHint}</FieldDescription>
            ) : null}
            <FieldError id="job-note-error">{error}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            loading={busy}
            onClick={() => void confirm()}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Close a job as filled (only after it went live) or cancelled, with a job-closure reason. */
export function CloseJobDialog({
  open,
  onOpenChange,
  status,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  status: JobStatus;
  onConfirm: (input: {
    outcome: JobCloseOutcome;
    reasonCodeId: string;
    note?: string;
  }) => Promise<void>;
}) {
  const api = useApiClient();
  const canFill = status === 'live' || status === 'on_hold';
  const [outcome, setOutcome] = useState<JobCloseOutcome>(canFill ? 'filled' : 'cancelled');
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reasons = useQuery({
    queryKey: ['masters', 'reason-codes', 'job_closure'],
    queryFn: () => api.masters.lookup('reason-codes', { category: 'job_closure', limit: 20 }),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  async function confirm() {
    if (!reasonId) {
      setError('Choose why the job is closing');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm({
        outcome,
        reasonCodeId: reasonId,
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      onOpenChange(false);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const outcomes: { value: JobCloseOutcome; title: string; description: string }[] = [
    ...(canFill
      ? [{ value: 'filled' as const, title: 'Position filled', description: 'Someone was hired.' }]
      : []),
    {
      value: 'cancelled',
      title: canFill ? 'Cancelled' : 'Withdraw this job',
      description: canFill
        ? 'The role is no longer needed.'
        : 'It will not be reviewed or published.',
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="Close this job"
          description="It leaves the job board. Candidates already in the pipeline stay on record."
        />
        <DialogBody className="grid gap-5">
          {outcomes.length > 1 ? (
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-semibold">Outcome</legend>
              {outcomes.map((o) => (
                <label
                  key={o.value}
                  className={cn(
                    'flex cursor-pointer gap-3 rounded-lg border p-3.5 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-ring',
                    outcome === o.value ? 'border-primary bg-primary-soft/50' : 'hover:bg-subtle',
                  )}
                >
                  <input
                    type="radio"
                    name="outcome"
                    value={o.value}
                    checked={outcome === o.value}
                    onChange={() => setOutcome(o.value)}
                    className="mt-1 accent-[var(--color-primary)]"
                  />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-semibold">{o.title}</span>
                    <span className="text-sm text-muted-foreground">{o.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <Field>
            <FieldLabel htmlFor="close-reason">Reason</FieldLabel>
            <Select
              id="close-reason"
              value={reasonId}
              onChange={(e) => setReasonId(e.target.value)}
              disabled={reasons.isPending}
              aria-invalid={error && !reasonId ? true : undefined}
            >
              <option value="">Choose a reason</option>
              {reasons.data?.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="close-note">Note (optional)</FieldLabel>
            <Textarea
              id="close-note"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          {error ? <Alert tone="error">{error}</Alert> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep it open
          </Button>
          <Button variant="destructive" loading={busy} onClick={() => void confirm()}>
            Close job
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
