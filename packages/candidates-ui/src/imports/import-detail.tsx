'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, formatIstDateTime, relativeTime } from '@recruit/auth-ui';
import {
  IMPORT_KIND_LABEL,
  type ImportJobItem,
  type ImportRowItem,
  type ImportRowOutcome,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  type Column,
  cn,
  DataTable,
  EmptyState,
  Skeleton,
} from '@recruit/ui';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ListChecks } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { IMPORTS_KEY } from '../lib/format';
import { ImportProgress, ImportStatusBadge, isActive } from './import-status';

const OUTCOME: Record<
  ImportRowOutcome,
  { label: string; plural: string; tone: 'success' | 'accent' | 'danger' | 'neutral' }
> = {
  created: { label: 'Added', plural: 'Added', tone: 'success' },
  duplicate: { label: 'Duplicate', plural: 'Duplicates', tone: 'accent' },
  failed: { label: 'Not added', plural: 'Problems', tone: 'danger' },
  skipped: { label: 'Skipped', plural: 'Skipped', tone: 'neutral' },
};

type Tab = ImportRowOutcome | 'all';

/** One import: live progress while it runs, then the row-by-row report. */
export function ImportDetail({ id, basePath }: { id: string; basePath: string }) {
  const api = useApiClient();
  const [tab, setTab] = useState<Tab>('all');
  const job = useQuery({
    queryKey: [...IMPORTS_KEY, 'detail', id],
    queryFn: () => api.internal.imports.get(id),
    refetchInterval: (q) => (q.state.data && isActive(q.state.data.status) ? 2_000 : false),
  });
  const running = job.data ? isActive(job.data.status) : false;

  // Keyed by progress, so the report refreshes as rows land and once more when the import ends.
  const processed = job.data?.counts.processed ?? 0;
  const rows = useInfiniteQuery({
    queryKey: [...IMPORTS_KEY, 'rows', id, tab, processed],
    queryFn: ({ pageParam }) =>
      api.internal.imports.rows(id, {
        ...(tab !== 'all' ? { outcome: tab } : {}),
        ...(pageParam ? { after: Number(pageParam) } : {}),
        limit: 50,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(job.data),
    placeholderData: keepPreviousData,
  });
  const items: ImportRowItem[] = rows.data?.pages.flatMap((p) => p.items) ?? [];

  if (job.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading import">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-28" />
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (job.isError) {
    return (
      <Alert tone="error" title="This import could not be loaded">
        {describeError(job.error)}
      </Alert>
    );
  }
  const j: ImportJobItem = job.data;

  const columns: Column<ImportRowItem>[] = [
    {
      key: 'row',
      header: j.kind === 'spreadsheet' ? 'Row' : '#',
      cell: (r) => <span className="text-muted-foreground tabular-nums">{r.rowNo}</span>,
    },
    {
      key: 'label',
      header: j.kind === 'spreadsheet' ? 'Name' : 'Resume',
      cell: (r) =>
        r.candidate ? (
          <Link href={`${basePath}/${r.candidate.id}`} className="font-medium hover:underline">
            {r.outcome === 'duplicate' ? r.label : (r.candidate.fullName ?? r.label)}
          </Link>
        ) : (
          <span className="font-medium break-all">{r.label}</span>
        ),
    },
    {
      key: 'outcome',
      header: 'Result',
      cell: (r) => <Badge tone={OUTCOME[r.outcome].tone}>{OUTCOME[r.outcome].label}</Badge>,
    },
    {
      key: 'message',
      header: 'Details',
      cell: (r) =>
        r.outcome === 'duplicate' && r.candidate ? (
          <span className="text-muted-foreground">
            Already in the database as{' '}
            <Link
              href={`${basePath}/${r.candidate.id}`}
              className="font-medium text-foreground hover:underline"
            >
              {r.candidate.fullName ?? 'a candidate'}
            </Link>
          </span>
        ) : (
          <span className="text-muted-foreground">{r.message ?? ''}</span>
        ),
    },
  ];

  const tabs: { key: Tab; label: string; count: number | null }[] = [
    { key: 'all', label: 'All', count: j.counts.processed },
    ...(['created', 'duplicate', 'failed', 'skipped'] as const).map((o) => ({
      key: o,
      label: OUTCOME[o].plural,
      count: j.counts[o],
    })),
  ];

  return (
    <div className="grid gap-6">
      <Link
        href={`${basePath}/imports`}
        className="inline-flex w-fit items-center gap-1.5 rounded-md text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> All imports
      </Link>

      <header className="grid gap-4">
        <div className="grid gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <ImportStatusBadge status={j.status} />
            <Badge>{IMPORT_KIND_LABEL[j.kind]}</Badge>
          </div>
          <h1 className="text-2xl font-semibold tracking-[-0.02em] break-all sm:text-[1.75rem]">
            {j.fileName}
          </h1>
          <p className="text-sm text-muted-foreground">
            Uploaded{' '}
            <time dateTime={j.createdAt} title={formatIstDateTime(j.createdAt)}>
              {relativeTime(j.createdAt)}
            </time>
            {j.createdBy ? ` by ${j.createdBy.fullName ?? j.createdBy.email}` : ''}
            {j.finishedAt ? ` · finished ${relativeTime(j.finishedAt)}` : ''}
          </p>
        </div>

        {j.status === 'failed' && j.error ? (
          <Alert tone="error" title="The import stopped">
            {j.error}
          </Alert>
        ) : null}

        <div className="grid gap-4 rounded-xl border bg-card p-5 shadow-card">
          <ImportProgress counts={j.counts} />
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(['created', 'duplicate', 'failed', 'skipped'] as const).map((o) => (
              <div key={o} className="grid gap-0.5">
                <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  <span
                    aria-hidden
                    className={cn(
                      'size-2 rounded-full',
                      o === 'created' && 'bg-success',
                      o === 'duplicate' && 'bg-accent',
                      o === 'failed' && 'bg-destructive',
                      o === 'skipped' && 'bg-muted-foreground/40',
                    )}
                  />
                  {OUTCOME[o].plural}
                </dt>
                <dd className="text-2xl font-semibold tabular-nums">
                  {j.counts[o].toLocaleString('en-IN')}
                </dd>
              </div>
            ))}
          </dl>
          {running ? (
            <p className="text-sm text-muted-foreground" role="status">
              You can leave this page; the import carries on.
            </p>
          ) : null}
        </div>
      </header>

      <section aria-labelledby="import-rows" className="grid gap-3">
        <h2 id="import-rows" className="text-lg font-semibold">
          Report
        </h2>
        <div role="group" aria-label="Show rows" className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={t.key === tab}
              onClick={() => setTab(t.key)}
              className={cn(
                'inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                t.key === tab
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-muted-foreground hover:border-input hover:text-foreground',
              )}
            >
              {t.label}
              <span className="tabular-nums opacity-70">{t.count ?? 0}</span>
            </button>
          ))}
        </div>
        <DataTable
          caption="Import report"
          columns={columns}
          rows={items}
          rowKey={(r) => String(r.rowNo)}
          loading={rows.isPending}
          empty={
            <EmptyState
              icon={<ListChecks />}
              title={running ? 'Nothing here yet' : 'No rows here'}
              description={
                running ? 'Rows appear as they are processed.' : 'Pick another result above.'
              }
            />
          }
        />
        {rows.hasNextPage ? (
          <Button
            variant="outline"
            className="justify-self-center"
            loading={rows.isFetchingNextPage}
            onClick={() => void rows.fetchNextPage()}
          >
            Load more
          </Button>
        ) : null}
      </section>
    </div>
  );
}
