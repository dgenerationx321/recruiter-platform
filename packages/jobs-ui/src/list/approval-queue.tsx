'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import { Alert, Badge, Button, EmptyState, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Building2, ClipboardCheck, MapPin } from 'lucide-react';
import Link from 'next/link';
import { PriorityBadge } from '../components/job-badges';
import { formatCtc, formatExperience } from '../lib/format';
import { JOBS_KEY } from './jobs-list';

/**
 * FR-REC-03: jobs waiting for approval, oldest first so nothing waits too long. Account managers
 * see their clients' jobs, team leads their team's (API scope).
 */
export function ApprovalQueue({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const queue = useQuery({
    queryKey: [...JOBS_KEY, 'internal', 'list', 'approvals'],
    queryFn: () => api.internal.jobs.list({ status: 'pending_approval', limit: 100 }),
  });

  if (queue.isPending) {
    return (
      <div className="grid gap-3" aria-busy aria-label="Loading approvals">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
    );
  }
  if (queue.isError) return <Alert tone="error">{describeError(queue.error)}</Alert>;

  const jobs = [...queue.data.items].reverse();
  if (jobs.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardCheck />}
        title="Nothing to approve"
        description="Jobs that clients or your team submit for approval will appear here."
      />
    );
  }

  return (
    <ul className="grid gap-3" aria-label="Jobs awaiting approval">
      {jobs.map((job) => (
        <li
          key={job.id}
          className="flex flex-col gap-4 rounded-xl border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:p-5"
        >
          <div className="grid min-w-0 flex-1 gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={job.source === 'client' ? 'accent' : 'neutral'}>
                {job.source === 'client' ? 'From client' : 'Internal'}
              </Badge>
              <PriorityBadge priority={job.priority} />
              <span className="text-xs text-muted-foreground">
                Waiting since {relativeTime(job.updatedAt)}
              </span>
            </div>
            <p className="truncate text-base font-semibold">{job.title}</p>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Building2 className="size-3.5" aria-hidden />
                {job.client.name}
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="size-3.5" aria-hidden />
                {job.locations.map((l) => l.name).join(', ') || 'Remote'}
              </span>
              <span>{formatExperience(job.minExpMonths, job.maxExpMonths)}</span>
              <span>{formatCtc(job.minCtcPaise, job.maxCtcPaise)}</span>
            </p>
          </div>
          <Button asChild className="shrink-0">
            <Link href={`${basePath}/${job.id}`}>Review</Link>
          </Button>
        </li>
      ))}
    </ul>
  );
}
