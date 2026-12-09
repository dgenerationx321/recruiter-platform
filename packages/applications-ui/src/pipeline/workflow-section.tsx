'use client';

import { ApiError } from '@recruit/auth-client';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import { formatLakhs, formatNotice } from '@recruit/candidates-ui';
import {
  type ApplicationDetail,
  CALL_OUTCOME_LABEL,
  CALL_OUTCOMES,
  type CallOutcome,
  QC_CHECK_LABEL,
  QC_CHECKS,
  type QcCheck,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone } from 'lucide-react';
import { useId, useState } from 'react';
import { applicationKey, PIPELINE_KEY } from '../lib/keys';

/** L1 calls (FR-REC-11) and the QC gate (FR-REC-12) inside the application drawer. */
export function WorkflowSection({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [calling, setCalling] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = (saved: ApplicationDetail) => {
    queryClient.setQueryData(applicationKey(d.id), saved);
    void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
  };

  return (
    <>
      <section className="grid gap-2" aria-labelledby="calls-title">
        <div className="flex items-center justify-between gap-2">
          <h3 id="calls-title" className="text-sm font-semibold">
            Calls
          </h3>
          {d.can.logCall ? (
            <Button variant="outline" size="sm" onClick={() => setCalling(true)}>
              <Phone aria-hidden /> Log call
            </Button>
          ) : null}
        </div>
        {d.calls.length === 0 ? (
          <p className="text-sm text-muted-foreground">No calls logged yet.</p>
        ) : (
          <ul className="grid gap-2">
            {d.calls.map((c) => (
              <li key={c.id} className="grid gap-0.5 rounded-lg border p-3 text-sm">
                <p className="font-medium">
                  {CALL_OUTCOME_LABEL[c.outcome]}
                  <span className="font-normal text-muted-foreground">
                    {' '}
                    · {c.recruiter?.fullName ?? 'Recruiter'} · {relativeTime(c.calledAt)}
                  </span>
                </p>
                {c.currentCtcPaise !== null ||
                c.expectedCtcPaise !== null ||
                c.noticeDays !== null ? (
                  <p className="text-muted-foreground">
                    {[
                      c.currentCtcPaise !== null ? `CTC ${formatLakhs(c.currentCtcPaise)}` : null,
                      c.expectedCtcPaise !== null
                        ? `expects ${formatLakhs(c.expectedCtcPaise)}`
                        : null,
                      c.noticeDays !== null ? `${formatNotice(c.noticeDays)} notice` : null,
                      c.communicationRating !== null
                        ? `communication ${c.communicationRating}/5`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                {c.reasonForChange ? <p>Why change: {c.reasonForChange}</p> : null}
                {c.notes ? (
                  <p className="whitespace-pre-line text-muted-foreground">{c.notes}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <CallDialog
          open={calling}
          onOpenChange={setCalling}
          detail={d}
          onSaved={(saved) => {
            save(saved);
            toast.success(
              saved.stage === 'l1_done' && d.stage !== 'l1_done' ? 'L1 done' : 'Call logged',
            );
          }}
        />
      </section>

      <section className="grid gap-2" aria-labelledby="qc-title">
        <h3 id="qc-title" className="text-sm font-semibold">
          Quality check
        </h3>
        {d.qc?.status === 'pending' ? (
          <p className="text-sm text-muted-foreground">
            Waiting for the screener since {relativeTime(d.qc.requestedAt)}
            {d.qc.note ? `: “${d.qc.note}”` : '.'}
          </p>
        ) : d.qc?.status === 'sent_back' ? (
          <Alert tone="warning" title={`Sent back${d.qc.reason ? `: ${d.qc.reason.name}` : ''}`}>
            {d.qc.comment}
          </Alert>
        ) : d.qc?.status === 'passed' ? (
          <p className="text-sm text-success">
            Passed by {d.qc.screener?.fullName ?? 'the screener'}
            {d.qc.decidedAt ? ` ${relativeTime(d.qc.decidedAt)}` : ''}.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Not sent to QC yet. Complete the L1 call first.
          </p>
        )}
        {d.can.requestQc ? (
          <Button
            size="sm"
            className="justify-self-start"
            loading={busy}
            onClick={() => {
              setBusy(true);
              api.internal.applications
                .requestQc(d.id)
                .then((saved) => {
                  save(saved);
                  toast.success('Sent to QC');
                })
                .catch((e: unknown) => toast.error(describeError(e)))
                .finally(() => setBusy(false));
            }}
          >
            Send to QC
          </Button>
        ) : null}
        {d.can.decideQc ? <QcDecision detail={d} onSaved={save} /> : null}
      </section>
    </>
  );
}

function CallDialog({
  open,
  onOpenChange,
  detail,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  detail: ApplicationDetail;
  onSaved: (saved: ApplicationDetail) => void;
}) {
  const api = useApiClient();
  const id = useId();
  const [outcome, setOutcome] = useState<CallOutcome>('interested');
  const [values, setValues] = useState({
    current: '',
    expected: '',
    notice: '',
    rating: '',
    reason: '',
    notes: '',
  });
  const [complete, setComplete] = useState(detail.stage !== 'l1_done');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  const text = (v: string) => (v.trim() === '' ? null : v.trim());
  const set = (k: keyof typeof values) => (e: { target: { value: string } }) =>
    setValues((cur) => ({ ...cur, [k]: e.target.value }));

  async function submit() {
    setBusy(true);
    setErrors({});
    try {
      const saved = await api.internal.applications.logCall(detail.id, {
        outcome,
        currentCtcLakhs: num(values.current),
        expectedCtcLakhs: num(values.expected),
        noticeDays: num(values.notice),
        communicationRating: num(values.rating),
        reasonForChange: text(values.reason),
        notes: text(values.notes),
        completeL1: outcome === 'interested' && complete,
      });
      onSaved(saved);
      onOpenChange(false);
    } catch (e) {
      const issues = e instanceof ApiError ? e.details?.issues : undefined;
      if (Array.isArray(issues)) {
        setErrors(
          Object.fromEntries(
            issues.flatMap((i: unknown) => {
              const issue = i as { path?: unknown; message?: unknown };
              return typeof issue.path === 'string' && typeof issue.message === 'string'
                ? [[issue.path, issue.message]]
                : [];
            }),
          ),
        );
      } else {
        toast.error(describeError(e));
      }
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof values, apiKey: string, label: string, props: object = {}) => (
    <Field>
      <FieldLabel htmlFor={`${id}-${key}`}>{label}</FieldLabel>
      <Input
        id={`${id}-${key}`}
        value={values[key]}
        onChange={set(key)}
        aria-invalid={errors[apiKey] ? true : undefined}
        {...props}
      />
      <FieldError>{errors[apiKey]}</FieldError>
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader title="Log a call" description="Confirm the facts the client will rely on." />
        <DialogBody className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${id}-outcome`}>Outcome</FieldLabel>
            <Select
              id={`${id}-outcome`}
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as CallOutcome)}
            >
              {CALL_OUTCOMES.map((o) => (
                <option key={o} value={o}>
                  {CALL_OUTCOME_LABEL[o]}
                </option>
              ))}
            </Select>
          </Field>
          {outcome === 'interested' ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {field('current', 'currentCtcLakhs', 'Current CTC (lakhs)', {
                  type: 'number',
                  inputMode: 'decimal',
                  min: 0,
                  step: 0.1,
                })}
                {field('expected', 'expectedCtcLakhs', 'Expected CTC (lakhs)', {
                  type: 'number',
                  inputMode: 'decimal',
                  min: 0,
                  step: 0.1,
                })}
                {field('notice', 'noticeDays', 'Notice period (days)', {
                  type: 'number',
                  inputMode: 'numeric',
                  min: 0,
                })}
                <Field>
                  <FieldLabel htmlFor={`${id}-rating`}>Communication</FieldLabel>
                  <Select
                    id={`${id}-rating`}
                    value={values.rating}
                    onChange={set('rating')}
                    aria-invalid={errors.communicationRating ? true : undefined}
                  >
                    <option value="">Rate 1 to 5</option>
                    {[5, 4, 3, 2, 1].map((r) => (
                      <option key={r} value={r}>
                        {r} — {['', 'Poor', 'Weak', 'Fair', 'Good', 'Excellent'][r]}
                      </option>
                    ))}
                  </Select>
                  <FieldError>{errors.communicationRating}</FieldError>
                </Field>
              </div>
              {field('reason', 'reasonForChange', 'Reason for change')}
            </>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${id}-notes`}>Notes</FieldLabel>
            <Textarea
              id={`${id}-notes`}
              rows={3}
              maxLength={2000}
              value={values.notes}
              onChange={set('notes')}
            />
          </Field>
          {outcome === 'interested' && detail.stage !== 'l1_done' ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <Checkbox checked={complete} onCheckedChange={(v) => setComplete(v === true)} />
              L1 is complete: move to “L1 call done”
            </label>
          ) : null}
          {errors.completeL1 ? <FieldError>{errors.completeL1}</FieldError> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Save call
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function QcDecision({
  detail: d,
  onSaved,
}: {
  detail: ApplicationDetail;
  onSaved: (saved: ApplicationDetail) => void;
}) {
  const api = useApiClient();
  const [checks, setChecks] = useState<Partial<Record<QcCheck, boolean>>>({});
  const [comment, setComment] = useState('');
  const [reasonId, setReasonId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'pass' | 'send_back' | null>(null);
  const reasons = useQuery({
    queryKey: ['masters', 'reason-codes', 'qc_send_back'],
    queryFn: () => api.masters.lookup('reason-codes', { category: 'qc_send_back', limit: 20 }),
    staleTime: 5 * 60_000,
  });
  const allTicked = QC_CHECKS.every((k) => checks[k]);

  async function decide(decision: 'pass' | 'send_back') {
    if (decision === 'send_back' && (!reasonId || comment.trim().length < 10)) {
      setError('To send back, choose a reason and say what needs fixing.');
      return;
    }
    setBusy(decision);
    setError(null);
    try {
      const saved = await api.internal.applications.decideQc(d.id, {
        decision,
        checklist: checks,
        comment: comment.trim() || null,
        ...(decision === 'send_back' ? { reasonId } : {}),
      });
      onSaved(saved);
      toast.success(decision === 'pass' ? 'QC passed' : 'Sent back to the recruiter');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="grid gap-3 rounded-xl border bg-subtle p-4">
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Checklist</legend>
        {QC_CHECKS.map((k) => (
          <label key={k} className="flex cursor-pointer items-start gap-2 text-sm">
            <Checkbox
              checked={checks[k] ?? false}
              onCheckedChange={(v) => setChecks((cur) => ({ ...cur, [k]: v === true }))}
              className="mt-0.5"
            />
            {QC_CHECK_LABEL[k]}
          </label>
        ))}
      </fieldset>
      <Field>
        <FieldLabel htmlFor="qc-comment">Comment</FieldLabel>
        <Textarea
          id="qc-comment"
          rows={2}
          maxLength={1000}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="qc-reason">Send-back reason</FieldLabel>
        <Select id="qc-reason" value={reasonId} onChange={(e) => setReasonId(e.target.value)}>
          <option value="">Only when sending back</option>
          {(reasons.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>
      {error ? <FieldError>{error}</FieldError> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={!allTicked}
          loading={busy === 'pass'}
          onClick={() => void decide('pass')}
        >
          Pass QC
        </Button>
        <Button
          size="sm"
          variant="outline"
          loading={busy === 'send_back'}
          onClick={() => void decide('send_back')}
        >
          Send back
        </Button>
      </div>
    </div>
  );
}
