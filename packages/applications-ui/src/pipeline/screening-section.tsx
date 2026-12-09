'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  type ApplicationScreening,
  OverrideScoreRequestSchema,
  SCORE_BUCKET_LABEL,
  type ScoreBucket,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  cn,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Skeleton,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, Loader2, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { PIPELINE_KEY } from '../lib/keys';

export const BUCKET_TONE: Record<ScoreBucket, 'success' | 'accent' | 'neutral'> = {
  strong: 'success',
  possible: 'accent',
  weak: 'neutral',
};

const screeningKey = (id: string) => ['screening', id] as const;

/**
 * FR-REC-10 in the application drawer: the AI score with its reasons, evidence and rule checks.
 * AI ranks and explains; the recruiter decides, and can override the score with a reason.
 */
export function ScreeningSection({ applicationId }: { applicationId: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: screeningKey(applicationId),
    queryFn: () => api.internal.screening.get(applicationId),
    refetchInterval: (q) => (q.state.data?.screening?.status === 'queued' ? 3_000 : false),
  });
  const [busy, setBusy] = useState(false);

  if (query.isPending)
    return <Skeleton className="h-24" aria-busy aria-label="Loading screening" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="The AI screening could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const s = query.data.screening;

  async function rerun() {
    setBusy(true);
    try {
      queryClient.setQueryData(
        screeningKey(applicationId),
        await api.internal.screening.rerun(applicationId),
      );
      toast.success('Screening queued');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-3" aria-labelledby="screening-title">
      <div className="flex items-center justify-between gap-2">
        <h3 id="screening-title" className="text-sm font-semibold">
          AI screening
        </h3>
        {s?.can.rerun || !s ? (
          <Button variant="ghost" size="sm" loading={busy} onClick={() => void rerun()}>
            <RefreshCw aria-hidden /> {s ? 'Score again' : 'Score now'}
          </Button>
        ) : null}
      </div>
      {!s ? (
        <p className="text-sm text-muted-foreground">Not screened yet.</p>
      ) : (
        <Result screening={s} applicationId={applicationId} />
      )}
    </section>
  );
}

function Result({
  screening: s,
  applicationId,
}: {
  screening: ApplicationScreening;
  applicationId: string;
}) {
  if (s.status === 'queued') {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Scoring against the rubric…
      </p>
    );
  }
  if (s.status === 'no_rubric') {
    return (
      <Alert tone="info" title="Waiting for a locked rubric">
        It is scored as soon as a lead locks the job&apos;s rubric.
      </Alert>
    );
  }
  if (s.status === 'failed' || (s.status === 'needs_review' && s.score === null)) {
    return (
      <>
        <Alert tone="warning" title="AI could not score this one">
          Review the profile yourself and set a score below.
        </Alert>
        {s.can.override ? <OverrideForm screening={s} applicationId={applicationId} /> : null}
      </>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-subtle p-3">
        <span className="text-3xl font-semibold tabular-nums">{s.score}</span>
        <div className="grid gap-0.5 text-sm">
          {s.bucket ? (
            <Badge tone={BUCKET_TONE[s.bucket]}>{SCORE_BUCKET_LABEL[s.bucket]}</Badge>
          ) : null}
          <span className="text-xs text-muted-foreground">
            Rubric {s.rubricScore ?? '—'} · Rules {s.ruleScore ?? '—'}
            {s.override ? ` · AI said ${s.aiScore ?? '—'}` : ''}
            {s.scoredAt ? ` · ${relativeTime(s.scoredAt)}` : ''}
          </span>
        </div>
      </div>
      {s.override ? (
        <p className="text-sm">
          <span className="font-semibold">Overridden to {s.override.score}</span>
          {s.override.by?.fullName ? ` by ${s.override.by.fullName}` : ''}: “{s.override.reason}”
        </p>
      ) : null}
      {s.summary ? <p className="text-sm leading-relaxed">{s.summary}</p> : null}

      {s.criteria.length > 0 ? (
        <ul className="grid gap-2">
          {s.criteria.map((c) => (
            <li key={c.label} className="grid gap-1 rounded-lg border p-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">
                  {c.label}
                  {c.mustHave ? (
                    <span className="text-xs text-destructive"> · must have</span>
                  ) : null}
                </span>
                <span className="flex gap-0.5" role="img" aria-label={`${c.score} of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        'h-2.5 w-2.5 rounded-sm',
                        i < c.score ? 'bg-primary' : 'bg-muted',
                      )}
                    />
                  ))}
                </span>
              </div>
              {c.evidence ? <p className="text-xs text-muted-foreground">“{c.evidence}”</p> : null}
            </li>
          ))}
        </ul>
      ) : null}

      {s.rules.length > 0 ? (
        <ul className="grid gap-1 text-sm">
          {s.rules.map((r) => (
            <li key={r.key} className="flex items-start gap-2">
              {r.passed ? (
                <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-label="Passed" />
              ) : (
                <CircleX className="mt-0.5 size-4 shrink-0 text-destructive" aria-label="Flagged" />
              )}
              {r.detail}
            </li>
          ))}
        </ul>
      ) : null}

      {s.redFlags.length > 0 ? (
        <Alert tone="warning" title="Worth checking">
          <ul className="list-disc pl-4">
            {s.redFlags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      {s.suggestedQuestions.length > 0 ? (
        <div className="grid gap-1">
          <p className="text-sm font-semibold">Ask on the call</p>
          <ul className="list-disc pl-5 text-sm text-muted-foreground">
            {s.suggestedQuestions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.can.override ? <OverrideForm screening={s} applicationId={applicationId} /> : null}
    </div>
  );
}

function OverrideForm({
  screening,
  applicationId,
}: {
  screening: ApplicationScreening;
  applicationId: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [score, setScore] = useState(String(screening.score ?? ''));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => setOpen(true)}
      >
        {screening.override ? 'Change override' : 'Override score'}
      </Button>
    );
  }

  async function save() {
    const parsed = OverrideScoreRequestSchema.safeParse({ score: Number(score), reason });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [
            String(i.path[0]),
            i.code === 'invalid_type' ? 'Enter a number from 0 to 100' : i.message,
          ]),
        ),
      );
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const saved = await api.internal.screening.override(applicationId, parsed.data);
      queryClient.setQueryData(screeningKey(applicationId), { screening: saved });
      void queryClient.invalidateQueries({ queryKey: PIPELINE_KEY });
      toast.success('Score overridden');
      setOpen(false);
      setReason('');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3 rounded-xl border p-3">
      <Field>
        <FieldLabel htmlFor="override-score">Your score (0–100)</FieldLabel>
        <Input
          id="override-score"
          type="number"
          inputMode="numeric"
          min={0}
          max={100}
          value={score}
          onChange={(e) => setScore(e.target.value)}
          className="max-w-32"
          aria-invalid={errors.score ? true : undefined}
        />
        <FieldError>{errors.score}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="override-reason">Why</FieldLabel>
        <Textarea
          id="override-reason"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Strong Java depth on the screening call"
          aria-invalid={errors.reason ? true : undefined}
        />
        <FieldError>{errors.reason}</FieldError>
      </Field>
      <div className="flex gap-2">
        <Button size="sm" loading={busy} onClick={() => void save()}>
          Save override
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
