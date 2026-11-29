'use client';

import type { JobsListParams } from '@recruit/auth-client';
import { useApiClient } from '@recruit/auth-client/react';
import { initials, relativeTime } from '@recruit/auth-ui';
import type { ClientJobListItem, InternalJobListItem, Page } from '@recruit/contracts';
import { Button, type Column, cn, DataTable, EmptyState, Input } from '@recruit/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { BriefcaseBusiness, ChevronRight, MapPin, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { JobStatusBadge, PriorityBadge } from '../components/job-badges';
import { formatCtc, formatExperience } from '../lib/format';

type Item = ClientJobListItem | InternalJobListItem;

interface Filter {
  key: string;
  label: string;
  status?: string;
  assigned?: 'me';
}

const CLIENT_FILTERS: Filter[] = [
  { key: 'open', label: 'Open', status: 'draft,pending_approval,changes_requested,live,on_hold' },
  { key: 'live', label: 'Live', status: 'live' },
  { key: 'review', label: 'In review', status: 'pending_approval,changes_requested' },
  { key: 'drafts', label: 'Drafts', status: 'draft' },
  { key: 'closed', label: 'Closed', status: 'closed' },
  { key: 'all', label: 'All' },
];

const INTERNAL_FILTERS: Filter[] = [
  { key: 'open', label: 'Open', status: 'draft,pending_approval,changes_requested,live,on_hold' },
  { key: 'mine', label: 'Assigned to me', assigned: 'me', status: 'live,on_hold' },
  { key: 'live', label: 'Live', status: 'live' },
  { key: 'approval', label: 'Awaiting approval', status: 'pending_approval' },
  { key: 'closed', label: 'Closed', status: 'filled,cancelled' },
  { key: 'all', label: 'All' },
];

export const JOBS_KEY = ['jobs'] as const;

/**
 * Jobs for either portal (FR-CLI-05 status for clients, FR-REC-01 "my jobs" for our team).
 * Filters are status groups rather than raw statuses, so the common views are one tap away.
 */
export function JobsList({
  mode,
  basePath,
  canCreate,
  initialFilter = 'open',
}: {
  mode: 'client' | 'internal';
  basePath: string;
  canCreate: boolean;
  initialFilter?: string;
}) {
  const api = useApiClient();
  const filters = mode === 'client' ? CLIENT_FILTERS : INTERNAL_FILTERS;
  const [filterKey, setFilterKey] = useState(initialFilter);
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const filter = filters.find((f) => f.key === filterKey) ?? filters[0];

  const jobs = useInfiniteQuery({
    queryKey: [...JOBS_KEY, mode, 'list', { q, filter: filter?.key }],
    queryFn: ({ pageParam }): Promise<Page<Item>> => {
      const params: JobsListParams = {
        ...(q ? { q } : {}),
        ...(filter?.status ? { status: filter.status } : {}),
        ...(filter?.assigned ? { assigned: filter.assigned } : {}),
        ...(pageParam ? { cursor: pageParam } : {}),
        limit: 25,
      };
      return mode === 'client' ? api.client.jobs.list(params) : api.internal.jobs.list(params);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows: Item[] = jobs.data?.pages.flatMap((page) => page.items) ?? [];

  const columns: Column<Item>[] = [
    {
      key: 'title',
      header: 'Job',
      cell: (job) => (
        <Link href={`${basePath}/${job.id}`} className="group flex min-w-0 items-center gap-3">
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate font-semibold group-hover:text-primary group-hover:underline">
                {job.title}
              </span>
              {'priority' in job ? <PriorityBadge priority={job.priority} /> : null}
            </span>
            <span className="flex min-w-0 items-center gap-1 truncate text-muted-foreground">
              {mode === 'internal' ? <span className="truncate">{job.client.name} · </span> : null}
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">{placeSummary(job)}</span>
            </span>
          </span>
          <ChevronRight
            className="ml-auto size-4 shrink-0 text-muted-foreground md:hidden"
            aria-hidden
          />
        </Link>
      ),
    },
    { key: 'status', header: 'Status', cell: (job) => <JobStatusBadge status={job.status} /> },
    {
      key: 'exp',
      header: 'Experience',
      hideOnMobile: true,
      cell: (job) => (
        <span className="whitespace-nowrap">
          {formatExperience(job.minExpMonths, job.maxExpMonths)}
        </span>
      ),
    },
    {
      key: 'ctc',
      header: 'CTC',
      hideOnMobile: true,
      className: 'hidden lg:table-cell',
      cell: (job) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatCtc(job.minCtcPaise, job.maxCtcPaise)}
        </span>
      ),
    },
    {
      key: 'openings',
      header: 'Openings',
      align: 'right',
      cell: (job) => <span className="tabular-nums">{job.openings}</span>,
    },
    ...(mode === 'internal'
      ? [
          {
            key: 'team',
            header: 'Team',
            hideOnMobile: true,
            cell: (job: Item) => <Assignees job={job as InternalJobListItem} />,
          },
        ]
      : []),
    {
      key: 'updated',
      header: 'Updated',
      hideOnMobile: true,
      className: 'hidden xl:table-cell',
      cell: (job) => (
        <span className="whitespace-nowrap text-muted-foreground">
          {relativeTime(job.updatedAt)}
        </span>
      ),
    },
  ];

  const filtered = Boolean(q) || filter?.key !== 'open';

  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by job title"
            aria-label="Search jobs"
            className="pl-9"
          />
        </div>
        {canCreate ? (
          <Button asChild className="shrink-0">
            <Link href={`${basePath}/new`}>
              <Plus aria-hidden /> New job
            </Link>
          </Button>
        ) : null}
      </div>

      <div role="group" aria-label="Show jobs" className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={f.key === filter?.key}
            onClick={() => setFilterKey(f.key)}
            className={cn(
              'h-9 cursor-pointer rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
              f.key === filter?.key
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-card text-muted-foreground hover:border-input hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <DataTable
        caption="Jobs"
        columns={columns}
        rows={rows}
        rowKey={(job) => job.id}
        loading={jobs.isPending}
        empty={
          <EmptyState
            icon={<BriefcaseBusiness />}
            title={filtered ? 'No jobs here' : 'No open jobs yet'}
            description={
              filtered
                ? 'Try another filter or search term.'
                : mode === 'client'
                  ? 'Post your first requisition. Our team reviews it and publishes it to the job board.'
                  : 'Create a job for a client, or wait for clients to submit requisitions.'
            }
            action={
              canCreate && !filtered ? (
                <Button asChild>
                  <Link href={`${basePath}/new`}>
                    <Plus aria-hidden /> New job
                  </Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      {jobs.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          loading={jobs.isFetchingNextPage}
          onClick={() => void jobs.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}

function placeSummary(job: Item): string {
  if (job.locations.length === 0) return job.workMode === 'remote' ? 'Remote' : 'Location not set';
  const [first, ...rest] = job.locations;
  const head = first?.name ?? '';
  const suffix = rest.length > 0 ? ` +${rest.length}` : '';
  return `${head}${suffix}${job.workMode === 'remote' ? ' · Remote' : ''}`;
}

function Assignees({ job }: { job: InternalJobListItem }) {
  if (job.assignees.length === 0) {
    return <span className="text-muted-foreground">Unassigned</span>;
  }
  const shown = job.assignees.slice(0, 3);
  const names = job.assignees.map((a) => a.user.fullName ?? a.user.email).join(', ');
  return (
    <span className="flex items-center" title={names}>
      <span className="sr-only">{names}</span>
      {shown.map((a) => (
        <span
          key={a.user.id}
          aria-hidden
          className="-ml-1.5 flex size-7 items-center justify-center rounded-full border-2 border-card bg-primary-soft text-[11px] font-bold text-primary-soft-foreground first:ml-0"
        >
          {initials(a.user.fullName, a.user.email)}
        </span>
      ))}
      {job.assignees.length > shown.length ? (
        <span aria-hidden className="ml-1 text-xs text-muted-foreground">
          +{job.assignees.length - shown.length}
        </span>
      ) : null}
    </span>
  );
}
