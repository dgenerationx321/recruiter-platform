'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  type JobRubric,
  RUBRIC_CRITERION_KIND_LABEL,
  RUBRIC_CRITERION_KINDS,
  RUBRIC_LIMITS,
  type RubricCriterionInput,
  type RubricCriterionKind,
  UpdateRubricRequestSchema,
} from '@recruit/contracts';
import { Alert, Badge, Button, Checkbox, cn, Input, Select, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Lock, Plus, Sparkles, Trash2, Unlock } from 'lucide-react';
import { useState } from 'react';

const rubricKey = (jobId: string) => ['rubric', jobId] as const;

/**
 * The job's screening rubric (docs/prd.md §6.2 step 1): AI drafts it from the JD when the job
 * goes live; a lead edits and locks it, and only a locked rubric is used for scoring.
 */
export function RubricPanel({ jobId }: { jobId: string }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: rubricKey(jobId),
    queryFn: () => api.internal.rubric.get(jobId),
    // While the draft is on its way, look again every few seconds.
    refetchInterval: (q) => (q.state.data?.generating ? 4_000 : false),
  });
  const [editing, setEditing] = useState(false);

  if (query.isPending) return <Skeleton className="h-32" aria-busy aria-label="Loading rubric" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="The rubric could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const { rubric, generating } = query.data;
  if (!rubric) {
    return (
      <p className="flex items-center gap-2 rounded-xl border bg-card px-4 py-4 text-sm text-muted-foreground">
        {generating ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden /> Drafting the rubric from the job
            description…
          </>
        ) : (
          'A rubric is drafted when the job goes live.'
        )}
      </p>
    );
  }

  return (
    <section
      aria-labelledby="rubric-title"
      className="grid gap-4 rounded-xl border bg-card p-4 sm:p-5"
    >
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="grid gap-1">
          <h2 id="rubric-title" className="flex flex-wrap items-center gap-2 font-semibold">
            Screening rubric
            <Badge tone={rubric.status === 'locked' ? 'success' : 'accent'}>
              {rubric.status === 'locked' ? 'Locked' : 'Draft'}
            </Badge>
            <Badge>{rubric.source === 'ai' ? 'AI draft' : 'Edited'}</Badge>
          </h2>
          <p className="text-sm text-muted-foreground">
            {rubric.status === 'locked'
              ? `Used to score applications${rubric.lockedBy?.fullName ? `; locked by ${rubric.lockedBy.fullName}` : ''}.`
              : 'Check the criteria and lock the rubric; scoring uses only a locked rubric.'}
          </p>
        </div>
        {editing ? null : (
          <RubricActions rubric={rubric} jobId={jobId} onEdit={() => setEditing(true)} />
        )}
      </header>

      {editing ? (
        <RubricEditor rubric={rubric} jobId={jobId} onDone={() => setEditing(false)} />
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {rubric.criteria.map((c) => (
            <li key={c.label} className="grid gap-1 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold">{c.label}</p>
                <Weight value={c.weight} />
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <span>{RUBRIC_CRITERION_KIND_LABEL[c.kind]}</span>
                {c.mustHave ? (
                  <Badge tone="danger" className="text-[11px]">
                    Must have
                  </Badge>
                ) : null}
              </div>
              {c.description ? (
                <p className="text-xs text-muted-foreground">{c.description}</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Weight({ value }: { value: number }) {
  return (
    <span className="flex shrink-0 gap-0.5" role="img" aria-label={`Weight ${value} of 5`}>
      {Array.from({ length: RUBRIC_LIMITS.maxWeight }, (_, i) => (
        <span
          key={i}
          className={cn('h-2.5 w-1.5 rounded-sm', i < value ? 'bg-primary' : 'bg-muted')}
        />
      ))}
    </span>
  );
}

function RubricActions({
  rubric,
  jobId,
  onEdit,
}: {
  rubric: JobRubric;
  jobId: string;
  onEdit: () => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  if (!rubric.can.manage) return null;

  async function run(key: string, call: () => Promise<JobRubric>, done: string) {
    setBusy(key);
    try {
      await call();
      await queryClient.invalidateQueries({ queryKey: rubricKey(jobId) });
      toast.success(done);
    } catch (e) {
      toast.error(describeError(e));
      void queryClient.invalidateQueries({ queryKey: rubricKey(jobId) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      {rubric.status === 'locked' ? (
        <Button
          variant="outline"
          size="sm"
          loading={busy === 'unlock'}
          onClick={() =>
            void run(
              'unlock',
              () => api.internal.rubric.unlock(jobId, rubric.version),
              'Rubric unlocked',
            )
          }
        >
          <Unlock aria-hidden /> Unlock
        </Button>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={onEdit}>
            Edit
          </Button>
          <Button
            variant="outline"
            size="sm"
            loading={busy === 'regenerate'}
            onClick={() =>
              void run(
                'regenerate',
                () => api.internal.rubric.regenerate(jobId, rubric.version),
                'A new draft is on its way',
              )
            }
          >
            <Sparkles aria-hidden /> New AI draft
          </Button>
          <Button
            size="sm"
            loading={busy === 'lock'}
            onClick={() =>
              void run(
                'lock',
                () => api.internal.rubric.lock(jobId, rubric.version),
                'Rubric locked',
              )
            }
          >
            <Lock aria-hidden /> Lock
          </Button>
        </>
      )}
    </div>
  );
}

function RubricEditor({
  rubric,
  jobId,
  onDone,
}: {
  rubric: JobRubric;
  jobId: string;
  onDone: () => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<RubricCriterionInput[]>(rubric.criteria);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<RubricCriterionInput>) =>
    setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    const body = { version: rubric.version, criteria: rows };
    const checked = UpdateRubricRequestSchema.safeParse(body);
    if (!checked.success) {
      setError([...new Set(checked.error.issues.map((i) => i.message))].join('; '));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.internal.rubric.update(jobId, body);
      await queryClient.invalidateQueries({ queryKey: rubricKey(jobId) });
      toast.success('Rubric saved');
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      {error ? (
        <Alert tone="error" title="Not saved">
          {error}
        </Alert>
      ) : null}
      <ol className="grid gap-2">
        {rows.map((r, i) => (
          <li
            key={i}
            className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_9rem_7rem_auto_auto] sm:items-center"
          >
            <label className="sr-only" htmlFor={`rubric-label-${i}`}>
              Criterion {i + 1}
            </label>
            <Input
              id={`rubric-label-${i}`}
              value={r.label}
              maxLength={RUBRIC_LIMITS.labelChars}
              placeholder="e.g. Java and Spring Boot"
              onChange={(e) => set(i, { label: e.target.value })}
            />
            <label className="sr-only" htmlFor={`rubric-kind-${i}`}>
              Kind of criterion {i + 1}
            </label>
            <Select
              id={`rubric-kind-${i}`}
              value={r.kind ?? 'other'}
              onChange={(e) => set(i, { kind: e.target.value as RubricCriterionKind })}
            >
              {RUBRIC_CRITERION_KINDS.map((k) => (
                <option key={k} value={k}>
                  {RUBRIC_CRITERION_KIND_LABEL[k]}
                </option>
              ))}
            </Select>
            <label className="sr-only" htmlFor={`rubric-weight-${i}`}>
              Weight of criterion {i + 1}
            </label>
            <Select
              id={`rubric-weight-${i}`}
              value={r.weight}
              onChange={(e) => set(i, { weight: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5].map((w) => (
                <option key={w} value={w}>
                  Weight {w}
                </option>
              ))}
            </Select>
            <label className="flex cursor-pointer items-center gap-2 text-sm whitespace-nowrap">
              <Checkbox
                checked={r.mustHave ?? false}
                onCheckedChange={(v) => set(i, { mustHave: v === true })}
              />
              Must have
            </label>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove criterion ${i + 1}`}
              onClick={() => setRows((cur) => cur.filter((_, j) => j !== i))}
            >
              <Trash2 aria-hidden />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button
          variant="outline"
          size="sm"
          disabled={rows.length >= RUBRIC_LIMITS.criteria}
          onClick={() =>
            setRows((cur) => [...cur, { label: '', kind: 'skill', weight: 3, mustHave: false }])
          }
          className="self-start"
        >
          <Plus aria-hidden /> Add criterion
        </Button>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onDone} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save rubric
          </Button>
        </div>
      </div>
    </div>
  );
}
