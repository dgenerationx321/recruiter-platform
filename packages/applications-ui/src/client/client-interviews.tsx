'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { formatExpMonths } from '@recruit/candidates-ui';
import {
  type ClientInterviewDetail,
  type ClientInterviewListItem,
  INTERVIEW_LIMITS,
  INTERVIEW_MODE_LABEL,
  INTERVIEW_RECOMMENDATION_LABEL,
  INTERVIEW_RECOMMENDATIONS,
  INTERVIEW_STATUS_LABEL,
  InterviewFeedbackRequestSchema,
  type InterviewRecommendation,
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
import { ArrowLeft, CalendarClock, CalendarDays, Plus, Star, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { istSlot } from '../interviews/format';
import { FeedbackView, InterviewRounds, STATUS_TONE } from '../interviews/interview-rounds';

const WHEN = [
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
] as const;

const listKey = (when: string) => ['client-interviews', when] as const;
const detailKey = (id: string) => ['client-interview', id] as const;

/** FR-CLI-09: the client's interviews; an interviewer sees only the rounds on their panel. */
export function ClientInterviewList() {
  const api = useApiClient();
  const [when, setWhen] = useState<(typeof WHEN)[number]['key']>('upcoming');
  const query = useQuery({
    queryKey: listKey(when),
    queryFn: () => api.client.interviews.list({ when }),
  });

  return (
    <div className="grid gap-6">
      <PageHeading
        title="Interviews"
        description="Rounds with shortlisted candidates. Record your scorecard once an interview is over."
      />
      <div role="tablist" aria-label="Which interviews" className="flex gap-1 border-b">
        {WHEN.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={when === t.key}
            onClick={() => setWhen(t.key)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              when === t.key
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {query.isPending ? (
        <div className="grid gap-3" aria-busy aria-label="Loading interviews">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      ) : query.isError ? (
        <Alert tone="error" title="Interviews could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <CalendarDays className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">
            {when === 'upcoming' ? 'No interviews coming up' : 'No past interviews yet'}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Shortlist a candidate on a job, then schedule a round from their profile.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {query.data.map((iv) => (
            <li key={iv.id}>
              <InterviewRow item={iv} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function InterviewRow({ item: iv }: { item: ClientInterviewListItem }) {
  return (
    <Link
      href={`/interviews/${iv.id}`}
      className="grid gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-subtle sm:grid-cols-[1fr_auto] sm:items-center sm:p-5"
    >
      <div className="grid min-w-0 gap-1">
        <p className="truncate font-semibold">
          {iv.candidate.fullName ?? 'Candidate'}
          <span className="font-normal text-muted-foreground">
            {' '}
            · Round {iv.roundNo}: {iv.title}
          </span>
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {iv.job.title}
          {iv.candidate.currentTitle ? ` · ${iv.candidate.currentTitle}` : ''}
        </p>
        <p className="flex items-center gap-1.5 text-sm">
          <CalendarClock className="size-3.5 text-muted-foreground" aria-hidden />
          {iv.start ? (
            <time dateTime={iv.start}>{istSlot(iv.start, iv.end)}</time>
          ) : (
            <span className="text-muted-foreground">Waiting for the candidate to pick a time</span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        {iv.mine ? (
          <Badge tone={iv.feedbackGiven ? 'success' : 'neutral'}>
            {iv.feedbackGiven ? 'Scorecard sent' : 'You are on the panel'}
          </Badge>
        ) : null}
        <Badge tone={STATUS_TONE[iv.status]}>{INTERVIEW_STATUS_LABEL[iv.status]}</Badge>
      </div>
    </Link>
  );
}

/** One round: the candidate in brief, the round, and the signed-in interviewer's scorecard. */
export function ClientInterviewView({ id }: { id: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const canSeeJob = useCan('jobs.job.read');
  const query = useQuery({ queryKey: detailKey(id), queryFn: () => api.client.interviews.get(id) });
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: detailKey(id) });
    void queryClient.invalidateQueries({ queryKey: ['client-interviews'] });
  };

  if (query.isPending) {
    return <Skeleton className="h-72" aria-busy aria-label="Loading interview" />;
  }
  if (query.isError) {
    return (
      <Alert tone="error" title="This interview could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const d = query.data;
  const iv = d.interview;
  const c = d.candidate;
  return (
    <div className="grid gap-6">
      <Link
        href="/interviews"
        className="inline-flex items-center gap-1.5 justify-self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> All interviews
      </Link>
      <div className="grid gap-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{c.fullName ?? 'Candidate'}</h1>
        <p className="text-[15px] text-muted-foreground">
          {[
            c.currentTitle && c.currentCompany
              ? `${c.currentTitle} at ${c.currentCompany}`
              : (c.currentTitle ?? c.headline),
            c.totalExpMonths !== null ? formatExpMonths(c.totalExpMonths) : null,
            d.job.title,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {c.skills.length > 0 ? (
          <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Skills">
            {c.skills.slice(0, 12).map((s) => (
              <li key={s}>
                <Badge>{s}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_minmax(0,26rem)] lg:items-start">
        <div className="grid gap-4 rounded-2xl border bg-card p-5">
          <InterviewRounds
            interviews={[iv]}
            canSchedule={false}
            actions={{
              schedule: () => Promise.resolve(),
              interviewers: () => api.client.interviews.interviewers(),
              reschedule: async (iid, body) => {
                await api.client.interviews.reschedule(iid, body);
                refresh();
              },
              cancel: async (iid, body) => {
                await api.client.interviews.cancel(iid, body);
                refresh();
              },
              outcome: async (iid, body) => {
                await api.client.interviews.outcome(iid, body);
                refresh();
              },
              pickSlot: async (iid, body) => {
                await api.client.interviews.pickSlot(iid, body);
                refresh();
              },
            }}
          />
          {canSeeJob ? (
            <p className="text-sm text-muted-foreground">
              {INTERVIEW_MODE_LABEL[iv.mode]} round. See the full profile on the{' '}
              <Link href={`/jobs/${d.job.id}/candidates`} className="text-primary hover:underline">
                job&apos;s candidates
              </Link>
              .
            </p>
          ) : null}
        </div>

        <div className="grid gap-4 rounded-2xl border bg-card p-5">
          <h2 className="font-semibold">Your scorecard</h2>
          {iv.can.giveFeedback ? (
            <ScorecardForm
              key={d.myFeedback?.id ?? 'new'}
              detail={d}
              onSaved={(saved) => {
                queryClient.setQueryData(detailKey(id), saved);
                void queryClient.invalidateQueries({ queryKey: ['client-interviews'] });
              }}
            />
          ) : d.myFeedback ? (
            <FeedbackView feedback={d.myFeedback} />
          ) : (
            <p className="text-sm text-muted-foreground">
              {iv.status === 'proposed' || iv.status === 'scheduled'
                ? 'The scorecard opens once the interview has started.'
                : 'There is no scorecard to give for this round.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ScorecardForm({
  detail: d,
  onSaved,
}: {
  detail: ClientInterviewDetail;
  onSaved: (saved: ClientInterviewDetail) => void;
}) {
  const api = useApiClient();
  const id = useId();
  const mine = d.myFeedback;
  const [rating, setRating] = useState<number>(mine?.rating ?? 0);
  const [recommendation, setRecommendation] = useState<InterviewRecommendation | ''>(
    mine?.recommendation ?? '',
  );
  const [criteria, setCriteria] = useState<{ criterion: string; rating: number; note: string }[]>(
    mine?.scorecard.map((c) => ({ ...c, note: c.note ?? '' })) ?? [
      { criterion: 'Technical depth', rating: 0, note: '' },
      { criterion: 'Communication', rating: 0, note: '' },
    ],
  );
  const [comments, setComments] = useState(mine?.comments ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save() {
    const parsed = InterviewFeedbackRequestSchema.safeParse({
      rating,
      recommendation: recommendation || undefined,
      scorecard: criteria
        .filter((c) => c.criterion.trim() && c.rating > 0)
        .map((c) => ({ criterion: c.criterion, rating: c.rating, note: c.note })),
      comments,
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) {
        const key = String(i.path[0]);
        next[key] ??=
          key === 'rating'
            ? 'Give an overall rating'
            : key === 'recommendation'
              ? 'Choose a recommendation'
              : i.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      onSaved(await api.client.interviews.feedback(d.interview.id, parsed.data));
      toast.success(mine ? 'Scorecard updated' : 'Scorecard sent');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-semibold">Overall</legend>
        <StarInput
          id={`${id}-overall`}
          label="Overall rating"
          value={rating}
          onChange={setRating}
        />
        <FieldError>{errors.rating}</FieldError>
      </fieldset>

      <fieldset className="grid gap-1.5">
        <legend className="mb-1 text-sm font-semibold">Recommendation</legend>
        <div className="grid grid-cols-2 gap-2">
          {INTERVIEW_RECOMMENDATIONS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={recommendation === r}
              onClick={() => setRecommendation(r)}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm font-medium transition-colors hover:bg-subtle',
                recommendation === r &&
                  'border-primary/60 bg-primary-soft text-primary-soft-foreground',
              )}
            >
              {INTERVIEW_RECOMMENDATION_LABEL[r]}
            </button>
          ))}
        </div>
        <FieldError>{errors.recommendation}</FieldError>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-1 text-sm font-semibold">Criteria (optional)</legend>
        {criteria.map((c, i) => (
          <div key={i} className="grid gap-2 rounded-lg border p-3">
            <div className="flex items-center gap-2">
              <label className="sr-only" htmlFor={`${id}-c-${i}`}>
                Criterion {i + 1}
              </label>
              <Input
                id={`${id}-c-${i}`}
                value={c.criterion}
                maxLength={INTERVIEW_LIMITS.criterionChars}
                onChange={(e) =>
                  setCriteria((cur) =>
                    cur.map((x, j) => (j === i ? { ...x, criterion: e.target.value } : x)),
                  )
                }
              />
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove criterion ${i + 1}`}
                onClick={() => setCriteria((cur) => cur.filter((_, j) => j !== i))}
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
            <StarInput
              id={`${id}-cr-${i}`}
              label={c.criterion || `Criterion ${i + 1}`}
              value={c.rating}
              onChange={(v) =>
                setCriteria((cur) => cur.map((x, j) => (j === i ? { ...x, rating: v } : x)))
              }
            />
            <label className="sr-only" htmlFor={`${id}-n-${i}`}>
              Note on {c.criterion || `criterion ${i + 1}`}
            </label>
            <Input
              id={`${id}-n-${i}`}
              placeholder="Note (optional)"
              value={c.note}
              maxLength={300}
              onChange={(e) =>
                setCriteria((cur) =>
                  cur.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)),
                )
              }
            />
          </div>
        ))}
        {criteria.length < INTERVIEW_LIMITS.criteria ? (
          <Button
            variant="ghost"
            size="sm"
            className="justify-self-start"
            onClick={() => setCriteria((cur) => [...cur, { criterion: '', rating: 0, note: '' }])}
          >
            <Plus aria-hidden /> Add criterion
          </Button>
        ) : null}
      </fieldset>

      <Field>
        <FieldLabel htmlFor={`${id}-comments`}>Comments</FieldLabel>
        <Textarea
          id={`${id}-comments`}
          rows={4}
          maxLength={INTERVIEW_LIMITS.commentsChars}
          value={comments}
          onChange={(e) => setComments(e.target.value)}
        />
      </Field>

      <Button className="justify-self-start" loading={busy} onClick={() => void save()}>
        {mine ? 'Update scorecard' : 'Send scorecard'}
      </Button>
    </div>
  );
}

/** Five stars as a radio group, keyboard friendly. */
function StarInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <label
          key={n}
          htmlFor={`${id}-${n}`}
          className="cursor-pointer rounded p-0.5 has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input
            id={`${id}-${n}`}
            type="radio"
            name={id}
            value={n}
            checked={value === n}
            onChange={() => onChange(n)}
            className="sr-only"
            aria-label={`${n} of 5`}
          />
          <Star
            aria-hidden
            className={cn('size-6', n <= value ? 'fill-accent text-accent' : 'text-border')}
          />
        </label>
      ))}
      <span className="ml-1 text-sm text-muted-foreground">
        {value > 0 ? `${value}/5` : 'Not rated'}
      </span>
    </div>
  );
}
