'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, initials } from '@recruit/auth-ui';
import type { JobWorkloadItem } from '@recruit/contracts';
import { Alert, Button, type Column, DataTable, EmptyState } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { UsersRound } from 'lucide-react';
import { useState } from 'react';
import { JOBS_KEY } from './jobs-list';

/**
 * FR-REC-04: open jobs per person. The bar compares people at a glance (live in teal, on hold in
 * amber); exact numbers sit next to it, so the colours are never the only signal.
 */
export function WorkloadView() {
  const api = useApiClient();
  const workload = useQuery({
    queryKey: [...JOBS_KEY, 'internal', 'workload'],
    queryFn: () => api.internal.jobs.workload(),
  });

  const [showIdle, setShowIdle] = useState(false);

  if (workload.isError) return <Alert tone="error">{describeError(workload.error)}</Alert>;
  const all = workload.data ?? [];
  // People with nothing open are who you assign next, but a long list of zeros buries the
  // busy ones, so they sit behind a toggle.
  const busy = all.filter((r) => r.live + r.onHold > 0);
  const idle = all.length - busy.length;
  const rows = showIdle || busy.length === 0 ? all : busy;
  const max = Math.max(1, ...rows.map((r) => r.live + r.onHold));

  const columns: Column<JobWorkloadItem>[] = [
    {
      key: 'person',
      header: 'Person',
      cell: (row) => (
        <span className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-foreground"
          >
            {initials(row.user.fullName, row.user.email)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">
              {row.user.fullName ?? row.user.email}
            </span>
            <span className="block truncate text-muted-foreground">{row.user.email}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'load',
      header: 'Open jobs',
      className: 'w-[40%]',
      cell: (row) => {
        const total = row.live + row.onHold;
        return (
          <span className="flex items-center gap-3">
            <span
              className="flex h-2.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
              aria-hidden
            >
              <span className="bg-primary" style={{ width: `${(row.live / max) * 100}%` }} />
              <span className="bg-accent" style={{ width: `${(row.onHold / max) * 100}%` }} />
            </span>
            <span className="w-24 shrink-0 text-right text-sm tabular-nums">
              <span className="font-semibold">{total}</span>
              {row.onHold > 0 ? (
                <span className="text-muted-foreground"> · {row.onHold} on hold</span>
              ) : null}
            </span>
          </span>
        );
      },
    },
    {
      key: 'roles',
      header: 'Recruiter · Screener · Lead',
      hideOnMobile: true,
      className: 'hidden whitespace-nowrap lg:table-cell',
      cell: (row) => (
        <span className="tabular-nums text-muted-foreground">
          {row.recruiter} · {row.screener} · {row.lead}
        </span>
      ),
    },
    {
      key: 'openings',
      header: 'Openings',
      align: 'right',
      cell: (row) => <span className="tabular-nums">{row.openings}</span>,
    },
  ];

  return (
    <div className="grid gap-3">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" aria-hidden /> Live
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-accent" aria-hidden /> On hold
        </span>
        <span>Openings count live jobs only.</span>
      </p>
      <DataTable
        caption="Workload"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.user.id}
        loading={workload.isPending}
        empty={
          <EmptyState
            icon={<UsersRound />}
            title="No one to show"
            description="Recruiters and screeners in your teams appear here once teams are set up."
          />
        }
      />
      {idle > 0 && busy.length > 0 ? (
        <Button
          variant="ghost"
          className="justify-self-center"
          onClick={() => setShowIdle((v) => !v)}
        >
          {showIdle ? 'Hide people with no open jobs' : `Show ${idle} people with no open jobs`}
        </Button>
      ) : null}
    </div>
  );
}
