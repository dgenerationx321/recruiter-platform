'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import type { FollowUpQuery } from '@recruit/contracts';
import { Alert, Badge, cn, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { CalendarHeart } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatDay } from './offer-section';

const TABS: { key: FollowUpQuery['due']; label: string }[] = [
  { key: 'week', label: 'Due this week' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'all', label: 'All pending' },
];

/** FR-REC-17: post-joining check-ins due for hires on the person's jobs. */
export function FollowUpsList({ pipelinePath }: { pipelinePath: (jobId: string) => string }) {
  const api = useApiClient();
  const [due, setDue] = useState<FollowUpQuery['due']>('week');
  const query = useQuery({
    queryKey: ['follow-ups', due],
    queryFn: () => api.internal.offers.due({ due }),
  });

  return (
    <div className="grid gap-6">
      <PageHeading
        title="Hire check-ins"
        description="Call new hires on day 1, 30, 60 and 90 so problems surface while the replacement guarantee still runs."
      />
      <div className="flex gap-1 border-b" role="tablist" aria-label="Which check-ins">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={due === t.key}
            onClick={() => setDue(t.key)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              due === t.key
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {query.isPending ? (
        <div className="grid gap-3" aria-busy aria-label="Loading check-ins">
          <Skeleton className="h-16" />
          <Skeleton className="h-16" />
        </div>
      ) : query.isError ? (
        <Alert tone="error" title="Check-ins could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <CalendarHeart className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">Nothing due</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Check-ins appear here once a candidate joins.
          </p>
        </div>
      ) : (
        <ul className="grid gap-3">
          {query.data.map((f) => (
            <li key={f.id}>
              <Link
                href={`${pipelinePath(f.job.id)}?open=${f.applicationId}`}
                className="grid gap-1 rounded-2xl border bg-card p-4 transition-colors hover:border-primary/40 hover:bg-subtle sm:grid-cols-[1fr_auto] sm:items-center"
              >
                <span className="grid min-w-0 gap-0.5">
                  <span className="truncate font-semibold">
                    {f.candidate.fullName ?? 'Candidate'}
                    <span className="font-normal text-muted-foreground"> · Day {f.day}</span>
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {f.job.title} · {f.job.clientName} · joined {formatDay(f.joinedOn)}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                  <span className="text-sm tabular-nums">{formatDay(f.dueOn)}</span>
                  {f.overdue ? <Badge tone="danger">Overdue</Badge> : <Badge>Due</Badge>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
