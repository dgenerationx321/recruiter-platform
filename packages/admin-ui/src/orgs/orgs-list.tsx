'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { relativeTime } from '@recruit/auth-ui';
import type { OrgListItem, OrgStatus } from '@recruit/contracts';
import { Button, type Column, DataTable, EmptyState, Input, Select } from '@recruit/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Building2, ChevronRight, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { OrgStatusBadge } from './org-status';

export const ORGS_KEY = ['admin', 'orgs'] as const;

/** FR-ADM-01: the client list. Account managers see only the clients they manage (API scope). */
export function OrgsList({
  canCreate,
  basePath = '/admin/orgs',
}: {
  canCreate: boolean;
  basePath?: string;
}) {
  const api = useApiClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | OrgStatus>('');
  const q = useDeferredValue(search.trim());

  const orgs = useInfiniteQuery({
    queryKey: [...ORGS_KEY, { q, status }],
    queryFn: ({ pageParam }) =>
      api.admin.orgs.list({
        q: q || undefined,
        status: status || undefined,
        cursor: pageParam,
        limit: 25,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = orgs.data?.pages.flatMap((page) => page.items) ?? [];

  const columns: Column<OrgListItem>[] = [
    {
      key: 'name',
      header: 'Client',
      cell: (org) => (
        <Link
          href={`${basePath}/${org.id}`}
          className="group flex min-w-0 items-center gap-3 rounded-md"
        >
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-bold text-muted-foreground"
            aria-hidden
          >
            {org.name.charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold group-hover:text-primary group-hover:underline">
              {org.name}
            </span>
            <span className="block truncate text-muted-foreground">{org.legalName ?? '—'}</span>
          </span>
          <ChevronRight className="ml-auto size-4 text-muted-foreground md:hidden" aria-hidden />
        </Link>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN',
      hideOnMobile: true,
      cell: (org) =>
        org.gstin ? (
          <span className="font-mono text-[13px] tracking-wide">{org.gstin}</span>
        ) : (
          <span className="text-muted-foreground">Not added</span>
        ),
    },
    {
      key: 'am',
      header: 'Account manager',
      cell: (org) =>
        org.accountManager ? (
          <span>{org.accountManager.fullName ?? org.accountManager.email}</span>
        ) : (
          <span className="text-muted-foreground">Unassigned</span>
        ),
    },
    {
      key: 'users',
      header: 'Users',
      align: 'right',
      cell: (org) => <span className="tabular-nums">{org.userCount}</span>,
    },
    { key: 'status', header: 'Status', cell: (org) => <OrgStatusBadge status={org.status} /> },
    {
      key: 'created',
      header: 'Added',
      hideOnMobile: true,
      cell: (org) => <span className="text-muted-foreground">{relativeTime(org.createdAt)}</span>,
    },
  ];

  const filtered = Boolean(q || status);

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
            placeholder="Search by name or GSTIN"
            aria-label="Search clients"
            className="pl-9"
          />
        </div>
        <div className="flex gap-3">
          {/* min-w-0 lets the select shrink on 360px phones instead of widening the row. */}
          <div className="min-w-0 flex-1 sm:flex-none">
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as '' | OrgStatus)}
              aria-label="Filter by status"
              className="sm:w-40"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="on_hold">On hold</option>
              <option value="archived">Archived</option>
            </Select>
          </div>
          {canCreate ? (
            <Button asChild className="shrink-0">
              <Link href={`${basePath}/new`}>
                <Plus aria-hidden /> New client
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      <DataTable
        caption="Clients"
        columns={columns}
        rows={rows}
        rowKey={(org) => org.id}
        loading={orgs.isPending}
        empty={
          <EmptyState
            icon={<Building2 />}
            title={filtered ? 'No clients match' : 'No clients yet'}
            description={
              filtered
                ? 'Try a different name, GSTIN or status.'
                : 'Add a client company, then invite their HR admin to the client portal.'
            }
            action={
              canCreate && !filtered ? (
                <Button asChild>
                  <Link href={`${basePath}/new`}>
                    <Plus aria-hidden /> New client
                  </Link>
                </Button>
              ) : undefined
            }
          />
        }
      />
      {orgs.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          loading={orgs.isFetchingNextPage}
          onClick={() => void orgs.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}
    </div>
  );
}
