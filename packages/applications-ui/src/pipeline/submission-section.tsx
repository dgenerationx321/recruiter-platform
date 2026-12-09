'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  type ApplicationDetail,
  CLIENT_SUBMISSION_STATUS_LABEL,
  SUBMISSION_LIMITS,
  SubmitApplicationRequestSchema,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { applicationKey, PIPELINE_KEY } from '../lib/keys';

/** Consent (FR-CAN-08) and the submission to the client (FR-REC-13) in the drawer. */
export function SubmissionSection({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const save = (saved: ApplicationDetail) => {
    queryClient.setQueryData(applicationKey(d.id), saved);
    void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
  };

  return (
    <section className="grid gap-3" aria-labelledby="client-title">
      <h3 id="client-title" className="text-sm font-semibold">
        Client
      </h3>

      <div className="grid gap-1 text-sm">
        <p className="font-medium">Candidate consent</p>
        {d.consent ? (
          <p className="text-muted-foreground">
            {d.consent.status === 'pending'
              ? `Asked ${relativeTime(d.consent.requestedAt)}; waiting for the candidate.`
              : d.consent.status === 'accepted'
                ? `Approved sharing with ${d.consent.company}.`
                : `Declined sharing with ${d.consent.company}.`}
          </p>
        ) : (
          <p className="text-muted-foreground">Not asked yet.</p>
        )}
        {d.can.requestConsent ? (
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            loading={asking}
            onClick={() => {
              setAsking(true);
              api.internal.applications
                .requestConsent(d.id)
                .then((saved) => {
                  save(saved);
                  toast.success('Consent requested');
                })
                .catch((e: unknown) => toast.error(describeError(e)))
                .finally(() => setAsking(false));
            }}
          >
            Ask for consent
          </Button>
        ) : null}
      </div>

      {d.submission ? (
        <div className="grid gap-2 rounded-xl border p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium">
              Submitted {relativeTime(d.submission.submittedAt)}
              {d.submission.submittedBy?.fullName ? ` by ${d.submission.submittedBy.fullName}` : ''}
            </span>
            <Badge tone="brand">{CLIENT_SUBMISSION_STATUS_LABEL[d.submission.clientStatus]}</Badge>
          </div>
          <p className="whitespace-pre-line">{d.submission.summary}</p>
          <ul className="list-disc pl-5 text-muted-foreground">
            {d.submission.keyPoints.map((k) => (
              <li key={k}>{k}</li>
            ))}
          </ul>
          {d.submission.clientFeedback ? <p>Client: “{d.submission.clientFeedback}”</p> : null}
        </div>
      ) : d.submit ? (
        d.submit.ready && d.can.submit ? (
          <SubmitForm detail={d} onSaved={save} />
        ) : (
          <Alert tone="info" title="Not ready to send to the client">
            <ul className="list-disc pl-4">
              {d.submit.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </Alert>
        )
      ) : null}
    </section>
  );
}

function SubmitForm({
  detail: d,
  onSaved,
}: {
  detail: ApplicationDetail;
  onSaved: (saved: ApplicationDetail) => void;
}) {
  const api = useApiClient();
  const [summary, setSummary] = useState('');
  const [points, setPoints] = useState<string[]>(['']);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function send() {
    const parsed = SubmitApplicationRequestSchema.safeParse({
      summary,
      keyPoints: points.map((p) => p.trim()).filter(Boolean),
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      onSaved(await api.internal.applications.submit(d.id, parsed.data));
      toast.success('Sent to the client');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 rounded-xl border bg-subtle p-4">
      <p className="text-sm text-muted-foreground">
        The client sees this card with the profile. Phone and email stay hidden until they
        shortlist.
      </p>
      <Field>
        <FieldLabel htmlFor="submit-summary">Why this candidate fits</FieldLabel>
        <Textarea
          id="submit-summary"
          rows={4}
          maxLength={SUBMISSION_LIMITS.summaryChars}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          aria-invalid={errors.summary ? true : undefined}
        />
        <FieldError>{errors.summary}</FieldError>
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">Key fit points</legend>
        {points.map((p, i) => (
          <div key={i} className="flex gap-2">
            <label className="sr-only" htmlFor={`submit-point-${i}`}>
              Key point {i + 1}
            </label>
            <Input
              id={`submit-point-${i}`}
              value={p}
              maxLength={SUBMISSION_LIMITS.keyPointChars}
              placeholder="e.g. Six years in payments"
              onChange={(e) =>
                setPoints((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))
              }
            />
            {points.length > 1 ? (
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove key point ${i + 1}`}
                onClick={() => setPoints((cur) => cur.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden />
              </Button>
            ) : null}
          </div>
        ))}
        <FieldError>{errors.keyPoints}</FieldError>
        {points.length < SUBMISSION_LIMITS.keyPoints ? (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() => setPoints((cur) => [...cur, ''])}
          >
            <Plus aria-hidden /> Add point
          </Button>
        ) : null}
      </fieldset>
      <Button className="justify-self-start" loading={busy} onClick={() => void send()}>
        <Send aria-hidden /> Send to client
      </Button>
    </div>
  );
}
