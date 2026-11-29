'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  type LocationKind,
  MASTER_TYPE_INFO,
  MASTER_TYPES,
  type MasterItem,
  type MasterStatusFilter,
  type MasterType,
  REASON_CATEGORIES,
  REASON_CATEGORY_LABEL,
  type ReasonCategory,
} from '@recruit/contracts';
import {
  Badge,
  Button,
  type Column,
  cn,
  DataTable,
  EmptyState,
  Input,
  Select,
  Switch,
  toast,
} from '@recruit/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Database, PencilLine, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { MasterDialog } from './master-dialog';
import { MASTERS_KEY, useStates } from './use-states';

/** Horizontal type switcher; links so each type has its own URL. */
function TypeNav({ active, basePath }: { active: MasterType; basePath: string }) {
  return (
    <nav aria-label="Master data types" className="-mx-4 min-w-0 sm:mx-0">
      <ul className="flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:flex-wrap sm:px-0">
        {MASTER_TYPES.map((type) => (
          <li key={type} className="shrink-0">
            <Link
              href={`${basePath}/${type}`}
              aria-current={type === active ? 'page' : undefined}
              className={cn(
                'flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground',
                type === active &&
                  'border-primary bg-primary text-primary-foreground hover:border-primary hover:text-primary-foreground',
              )}
            >
              {MASTER_TYPE_INFO[type].label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** FR-ADM-05: browse, add, edit and (de)activate one type of master data. */
export function MastersManager({
  type,
  basePath = '/admin/masters',
}: {
  type: MasterType;
  basePath?: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const info = MASTER_TYPE_INFO[type];
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<MasterStatusFilter>('all');
  const [kind, setKind] = useState<'' | LocationKind>('');
  const [stateId, setStateId] = useState('');
  const [category, setCategory] = useState<'' | ReasonCategory>('');
  const [editing, setEditing] = useState<MasterItem | 'new' | null>(null);
  const q = useDeferredValue(search.trim());
  const isLocations = type === 'locations';
  const states = useStates();

  const filters = {
    q: q || undefined,
    status,
    kind: (isLocations && kind) || undefined,
    parentId: (isLocations && kind === 'city' && stateId) || undefined,
    category: (type === 'reason-codes' && category) || undefined,
  };
  const masters = useInfiniteQuery({
    queryKey: [...MASTERS_KEY, type, filters],
    queryFn: ({ pageParam }) =>
      api.admin.masters.list(type, {
        ...filters,
        ...(pageParam ? { cursor: Number(pageParam) } : {}),
        limit: 50,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = masters.data?.pages.flatMap((page) => page.items) ?? [];

  const refresh = () => queryClient.invalidateQueries({ queryKey: [...MASTERS_KEY, type] });

  const toggle = useMutation({
    mutationFn: (item: MasterItem) =>
      api.admin.masters.update(type, item.id, { version: item.version, isActive: !item.isActive }),
    onSuccess: (saved) => {
      toast.success(
        saved.isActive
          ? `${saved.name} is active again`
          : `${saved.name} is inactive and hidden from pickers`,
      );
      void refresh();
    },
    onError: (e) => {
      toast.error(describeError(e));
      void refresh();
    },
  });

  const columns: Column<MasterItem>[] = [
    {
      key: 'name',
      header: 'Name',
      cell: (item) => (
        <div className="min-w-0">
          <p className={cn('font-semibold', !item.isActive && 'text-muted-foreground')}>
            {item.name}
          </p>
          {item.aliases.length > 0 ? (
            <p className="truncate text-[13px] text-muted-foreground">
              Also matches {item.aliases.join(', ')}
            </p>
          ) : null}
        </div>
      ),
    },
    ...(isLocations
      ? [
          {
            key: 'kind',
            header: 'Type',
            cell: (item: MasterItem) => (
              <Badge tone={item.kind === 'state' ? 'brand' : 'neutral'}>
                {item.kind === 'state' ? 'State / UT' : 'City'}
              </Badge>
            ),
          },
          {
            key: 'parent',
            header: 'State · GST code',
            cell: (item: MasterItem) =>
              item.kind === 'city' ? (
                <span>{item.parent?.name ?? '—'}</span>
              ) : (
                <span className="font-mono text-[13px] tabular-nums">{item.stateCode ?? '—'}</span>
              ),
          },
        ]
      : []),
    ...(type === 'reason-codes'
      ? [
          {
            key: 'category',
            header: 'Category',
            cell: (item: MasterItem) => (
              <Badge tone="accent">
                {item.category ? REASON_CATEGORY_LABEL[item.category] : '—'}
              </Badge>
            ),
          },
        ]
      : []),
    {
      key: 'updated',
      header: 'Updated',
      hideOnMobile: true,
      cell: (item) => <span className="text-muted-foreground">{relativeTime(item.updatedAt)}</span>,
    },
    {
      key: 'active',
      header: 'Active',
      cell: (item) => (
        <Switch
          checked={item.isActive}
          disabled={toggle.isPending && toggle.variables.id === item.id}
          onCheckedChange={() => toggle.mutate(item)}
          aria-label={`${item.name} active`}
        />
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (item) => (
        <Button variant="ghost" size="sm" onClick={() => setEditing(item)}>
          <PencilLine aria-hidden /> Edit<span className="sr-only"> {item.name}</span>
        </Button>
      ),
    },
  ];

  const filtered = Boolean(q || status !== 'all' || kind || category);

  return (
    <div className="grid grid-cols-1 gap-5">
      <TypeNav active={type} basePath={basePath} />
      <p className="text-sm text-muted-foreground">{info.description}</p>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or alias"
            aria-label={`Search ${info.label.toLowerCase()}`}
            className="pl-9"
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex">
          {isLocations ? (
            <div className="min-w-0 sm:w-36">
              <Select
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as '' | LocationKind);
                  setStateId('');
                }}
                aria-label="Filter by type"
              >
                <option value="">States &amp; cities</option>
                <option value="state">States / UTs</option>
                <option value="city">Cities</option>
              </Select>
            </div>
          ) : null}
          {isLocations && kind === 'city' ? (
            <div className="min-w-0 sm:w-48">
              <Select
                value={stateId}
                onChange={(e) => setStateId(e.target.value)}
                aria-label="Filter by state"
              >
                <option value="">All states</option>
                {states.data?.map((state) => (
                  <option key={state.id} value={state.id}>
                    {state.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          {type === 'reason-codes' ? (
            <div className="min-w-0 sm:w-48">
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as '' | ReasonCategory)}
                aria-label="Filter by category"
              >
                <option value="">All categories</option>
                {REASON_CATEGORIES.map((value) => (
                  <option key={value} value={value}>
                    {REASON_CATEGORY_LABEL[value]}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          <div className="min-w-0 sm:w-36">
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as MasterStatusFilter)}
              aria-label="Filter by status"
            >
              <option value="all">Any status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </Select>
          </div>
          <Button onClick={() => setEditing('new')} className="col-span-2 sm:col-span-1">
            <Plus aria-hidden /> Add {info.singular}
          </Button>
        </div>
      </div>

      <DataTable
        caption={info.label}
        columns={columns}
        rows={rows}
        rowKey={(item) => item.id}
        loading={masters.isPending}
        empty={
          <EmptyState
            icon={<Database />}
            title={
              filtered
                ? `No ${info.label.toLowerCase()} match`
                : `No ${info.label.toLowerCase()} yet`
            }
            description={
              filtered
                ? 'Try another spelling or clear the filters. Aliases are searched too.'
                : `Add the first ${info.singular} so people can pick it across the product.`
            }
            action={
              filtered ? undefined : (
                <Button onClick={() => setEditing('new')}>
                  <Plus aria-hidden /> Add {info.singular}
                </Button>
              )
            }
          />
        }
      />
      {masters.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          loading={masters.isFetchingNextPage}
          onClick={() => void masters.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}

      {editing ? (
        <MasterDialog
          type={type}
          item={editing === 'new' ? null : editing}
          defaults={{
            kind: kind || undefined,
            parentId: stateId || undefined,
            category: category || undefined,
          }}
          onClose={() => setEditing(null)}
          onSaved={() => void refresh()}
        />
      ) : null}
    </div>
  );
}
