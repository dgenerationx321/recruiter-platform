'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { type ResumeHelpItem, RESUME_HELP_LIMITS } from '@recruit/contracts';
import { Alert, Badge, Button, Card, CardContent, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Copy, Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

const KEY = ['candidate', 'resume-help'];

function copy(text: string) {
  void navigator.clipboard
    .writeText(text)
    .then(() => toast.success('Copied'))
    .catch(() => toast.error('Select the text and copy it'));
}

/**
 * FR-CAN-12: suggestions for the candidate's resume: a better summary, stronger work bullets
 * and tips, plus an ATS-style match when a job is given. Nothing is changed on their profile;
 * they copy what they like.
 */
export function ResumeHelpPage({ job }: { job: { id: string; title: string } | null }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const recent = useQuery({ queryKey: KEY, queryFn: () => api.candidate.resumeHelp.recent() });
  const shown = useQuery({
    queryKey: [...KEY, current],
    queryFn: () => api.candidate.resumeHelp.get(current ?? ''),
    enabled: current !== null,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 2_000 : false),
  });

  async function start() {
    setStarting(true);
    try {
      const item = await api.candidate.resumeHelp.request({ jobId: job?.id ?? null });
      queryClient.setQueryData([...KEY, item.id], item);
      setCurrent(item.id);
      void queryClient.invalidateQueries({ queryKey: KEY, exact: true });
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setStarting(false);
    }
  }

  const item = shown.data ?? (current === null ? recent.data?.[0] : undefined);
  return (
    <div className="grid gap-6">
      <PageHeading
        title="Resume help"
        description={
          job
            ? `See how your profile matches ${job.title}, and how to say what you do more clearly.`
            : 'Suggestions to make your summary and work history clearer. Nothing changes until you copy it in.'
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void start()} loading={starting}>
          <Sparkles aria-hidden /> {job ? `Check my profile for ${job.title}` : 'Get suggestions'}
        </Button>
        <span className="text-sm text-muted-foreground">
          Up to {RESUME_HELP_LIMITS.perDay} a day. It reads your profile and resume, never your
          contact details.
        </span>
      </div>
      {recent.isPending && current === null ? (
        <Skeleton className="h-40" aria-busy aria-label="Loading" />
      ) : item ? (
        <HelpResult item={item} />
      ) : (
        <p className="text-sm text-muted-foreground">No suggestions yet.</p>
      )}
    </div>
  );
}

function HelpResult({ item }: { item: ResumeHelpItem }) {
  if (item.status === 'pending') {
    return (
      <Card aria-live="polite">
        <CardContent className="grid gap-2 pt-5">
          <p className="font-semibold">Reading your profile…</p>
          <Skeleton className="h-24" aria-hidden />
        </CardContent>
      </Card>
    );
  }
  if (item.status === 'failed' || !item.result) {
    return <Alert tone="error">Suggestions could not be made this time. Try again.</Alert>;
  }
  const { ats, rewrite } = item.result;
  return (
    <div className="grid gap-4" aria-live="polite">
      <p className="text-sm text-muted-foreground">
        {item.job ? `For ${item.job.title}, ` : ''}
        {relativeTime(item.createdAt)}
        {item.mode === 'rules' ? ' · built-in suggestions' : ''}
      </p>
      {ats ? (
        <Card>
          <CardContent className="grid gap-3 pt-5">
            <div className="flex items-baseline gap-3">
              <span className="text-4xl font-semibold tabular-nums">{ats.score}%</span>
              <span className="text-sm text-muted-foreground">
                of the job&apos;s skills show in your profile (must-haves count double)
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-muted"
              role="meter"
              aria-label="Skills match"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ats.score}
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${ats.score}%` }} />
            </div>
            {ats.matched.length > 0 ? (
              <p className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="mr-1 text-muted-foreground">Shows:</span>
                {ats.matched.map((s) => (
                  <Badge key={s} tone="success">
                    {s}
                  </Badge>
                ))}
              </p>
            ) : null}
            {ats.missing.length > 0 ? (
              <p className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="mr-1 text-muted-foreground">Not found:</span>
                {ats.missing.map((s) => (
                  <Badge key={s} tone={ats.missingMustHave.includes(s) ? 'danger' : 'neutral'}>
                    {s}
                    {ats.missingMustHave.includes(s) ? ' (must-have)' : ''}
                  </Badge>
                ))}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardContent className="grid gap-2 pt-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Suggested summary</h2>
            <Button size="sm" variant="ghost" onClick={() => copy(rewrite.summary)}>
              <Copy aria-hidden /> Copy
            </Button>
          </div>
          <p className="text-sm leading-relaxed">{rewrite.summary}</p>
        </CardContent>
      </Card>
      {rewrite.bullets.length > 0 ? (
        <Card>
          <CardContent className="grid gap-3 pt-5">
            <h2 className="font-semibold">Stronger work bullets</h2>
            <ul className="grid gap-3">
              {rewrite.bullets.map((b) => (
                <li key={b.original} className="grid gap-1 text-sm">
                  <span className="text-muted-foreground line-through decoration-muted-foreground/40">
                    {b.original}
                  </span>
                  <span className="flex items-start gap-2">
                    <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="mr-auto">{b.improved}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label={`Copy: ${b.improved}`}
                      onClick={() => copy(b.improved)}
                    >
                      <Copy aria-hidden />
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      {rewrite.tips.length > 0 ? (
        <Card>
          <CardContent className="grid gap-2 pt-5">
            <h2 className="font-semibold">Tips</h2>
            <ul className="list-disc pl-5 text-sm">
              {rewrite.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
      <p className="text-sm">
        <Link href="/account/profile" className="font-semibold text-primary hover:underline">
          Edit your profile
        </Link>{' '}
        to use what you like.
      </p>
    </div>
  );
}
