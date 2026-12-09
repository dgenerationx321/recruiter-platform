'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { Alert, Badge, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { ClipboardCheck } from 'lucide-react';
import Link from 'next/link';

/** The screener's queue (FR-REC-12): applications waiting for QC on jobs they screen. */
export function QcQueue({ jobsPath }: { jobsPath: string }) {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['qc-queue'],
    queryFn: () => api.internal.applications.qcQueue(),
    refetchInterval: 30_000,
  });

  return (
    <div className="grid gap-6">
      <PageHeading
        title="QC queue"
        description="Profiles waiting for your check before they reach the client, oldest first."
      />
      {query.isPending ? (
        <Skeleton className="h-48" aria-busy aria-label="Loading the queue" />
      ) : query.isError ? (
        <Alert tone="error" title="The queue could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <ClipboardCheck className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">Nothing waiting</p>
          <p className="text-sm text-muted-foreground">
            New requests from recruiters show up here.
          </p>
        </div>
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {query.data.map((item) => (
            <li key={item.reviewId}>
              <Link
                href={`${jobsPath}/${item.job.id}/pipeline?open=${item.applicationId}`}
                className="flex flex-col gap-1 px-4 py-3 hover:bg-subtle sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="grid min-w-0 gap-0.5">
                  <span className="truncate font-semibold">
                    {item.candidate.fullName ?? 'Name not given'}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {item.job.title} · {item.job.clientName}
                  </span>
                  {item.note ? <span className="truncate text-sm">“{item.note}”</span> : null}
                </span>
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  {item.score !== null ? (
                    <Badge className="tabular-nums">AI {item.score}</Badge>
                  ) : null}
                  <span>
                    {item.requestedBy?.fullName ?? 'Recruiter'} · {relativeTime(item.requestedAt)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
