'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import type { ReasonCategory } from '@recruit/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Select,
  Textarea,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';

/** Closing an application: a reason from the right list, and an optional note for our team. */
export function ReasonDialog({
  open,
  onOpenChange,
  title,
  description,
  category,
  confirmLabel,
  withNote = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  category: ReasonCategory;
  confirmLabel: string;
  withNote?: boolean;
  onConfirm: (reasonId: string, note: string | undefined) => Promise<void>;
}) {
  const api = useApiClient();
  const id = useId();
  const [reasonId, setReasonId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reasons = useQuery({
    queryKey: ['masters', 'reason-codes', category],
    queryFn: () => api.masters.lookup('reason-codes', { category, limit: 20 }),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  async function confirm() {
    if (!reasonId) {
      setError('Pick a reason to continue');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reasonId, note.trim() || undefined);
      setReasonId('');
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
        <DialogBody className="grid gap-4">
          {reasons.isError ? (
            <Alert tone="error" title="The reasons could not be loaded">
              {describeError(reasons.error)}
            </Alert>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${id}-reason`}>Reason</FieldLabel>
            <Select
              id={`${id}-reason`}
              value={reasonId}
              disabled={reasons.isPending}
              onChange={(e) => {
                setReasonId(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
            >
              <option value="">{reasons.isPending ? 'Loading…' : 'Choose a reason'}</option>
              {(reasons.data ?? []).map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
            <FieldError id={`${id}-error`}>{error}</FieldError>
          </Field>
          {withNote ? (
            <Field>
              <FieldLabel htmlFor={`${id}-note`}>Note for the team (optional)</FieldLabel>
              <Textarea
                id={`${id}-note`}
                rows={3}
                maxLength={1000}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" loading={busy} onClick={() => void confirm()}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
