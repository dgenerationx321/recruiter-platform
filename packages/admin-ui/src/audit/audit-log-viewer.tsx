'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeDevice, formatIstDateTime, relativeTime } from '@recruit/auth-ui';
import {
  AUDIT_ENTITY_TYPES,
  AUDIT_MODULES,
  type AuditEntityType,
  type AuditLogItem,
  type AuditModule,
} from '@recruit/contracts';
import {
  Badge,
  Button,
  type Column,
  cn,
  DataTable,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  EmptyState,
  Field,
  FieldLabel,
  Input,
  Select,
} from '@recruit/ui';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ChevronRight, RotateCcw, ScrollText } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { type DiffRow, diffSnapshots } from './audit-diff';

const MODULE_LABEL: Record<AuditModule, string> = {
  auth: 'Sign-in & sessions',
  iam: 'Users & roles',
  organizations: 'Clients & teams',
  masters: 'Master data',
  settings: 'Settings',
};

const ENTITY_LABEL: Record<AuditEntityType, string> = {
  user: 'User',
  session: 'Session',
  organization: 'Organization',
  team: 'Team',
  master: 'Master data',
  setting: 'Setting',
};

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACTION = /^[a-z_]+(\.[a-z_]+)*$/;

/** Security-relevant failures stand out in the list. */
const isAlarming = (action: string) => /failed|reuse_detected|locked/.test(action);

function actorLabel(item: AuditLogItem): { primary: string; secondary?: string } {
  if (item.actor) {
    return item.actor.fullName
      ? {
          primary: item.actor.fullName,
          ...(item.actor.email ? { secondary: item.actor.email } : {}),
        }
      : { primary: item.actor.email ?? `User ${item.actor.id}` };
  }
  return { primary: item.actorType === 'system' ? 'System' : 'Anonymous' };
}

/** FR-ADM-10: who did what, when, from where; newest first. */
export function AuditLogViewer() {
  const api = useApiClient();
  const [module, setModule] = useState<'' | AuditModule>('');
  const [entityType, setEntityType] = useState<'' | AuditEntityType>('');
  const [actorEmail, setActorEmail] = useState('');
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [open, setOpen] = useState<AuditLogItem | null>(null);

  // Free-text filters apply once they are well-formed, so typing never triggers a 400.
  const email = useDeferredValue(actorEmail.trim());
  const actionText = useDeferredValue(action.trim().toLowerCase());
  const rangeInvalid = Boolean(from && to && from > to);
  const filters = {
    module: module || undefined,
    entityType: entityType || undefined,
    actorEmail: EMAIL.test(email) ? email : undefined,
    action: ACTION.test(actionText) ? actionText : undefined,
    from: (!rangeInvalid && from) || undefined,
    to: (!rangeInvalid && to) || undefined,
  };

  const logs = useInfiniteQuery({
    queryKey: ['admin', 'audit-logs', filters],
    queryFn: ({ pageParam }) =>
      api.admin.auditLogs({ ...filters, ...(pageParam ? { cursor: pageParam } : {}), limit: 50 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = logs.data?.pages.flatMap((page) => page.items) ?? [];
  const filtered = Boolean(module || entityType || actorEmail || action || from || to);

  function reset() {
    setModule('');
    setEntityType('');
    setActorEmail('');
    setAction('');
    setFrom('');
    setTo('');
  }

  const columns: Column<AuditLogItem>[] = [
    {
      key: 'event',
      header: 'Event',
      cell: (item) => (
        <button
          type="button"
          onClick={() => setOpen(item)}
          className="group flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <span
            className={cn(
              'size-2 shrink-0 rounded-full',
              isAlarming(item.action) ? 'bg-destructive' : 'bg-primary/60',
            )}
            aria-hidden
          />
          <span className="min-w-0">
            <span className="block truncate font-mono text-[13px] font-semibold group-hover:text-primary group-hover:underline">
              {item.action}
            </span>
            <span className="block text-[13px] text-muted-foreground md:hidden">
              {relativeTime(item.createdAt)}
            </span>
          </span>
          <ChevronRight
            className="ml-auto size-4 shrink-0 text-muted-foreground md:hidden"
            aria-hidden
          />
        </button>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      cell: (item) => {
        const label = actorLabel(item);
        return (
          <span className="block max-w-56 min-w-0">
            <span className={cn('block truncate', !item.actor && 'text-muted-foreground')}>
              {label.primary}
            </span>
            {label.secondary ? (
              <span className="hidden truncate text-[13px] text-muted-foreground md:block">
                {label.secondary}
              </span>
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'entity',
      header: 'Record',
      cell: (item) => (
        <span className="inline-flex min-w-0 items-center gap-2">
          <Badge tone="neutral">
            {ENTITY_LABEL[item.entityType as AuditEntityType] ?? item.entityType}
          </Badge>
        </span>
      ),
    },
    {
      key: 'ip',
      header: 'IP address',
      hideOnMobile: true,
      className: 'hidden lg:table-cell',
      cell: (item) => (
        <span className="font-mono text-xs text-muted-foreground">{item.ip ?? '—'}</span>
      ),
    },
    {
      key: 'when',
      header: 'When (IST)',
      hideOnMobile: true,
      cell: (item) => (
        <time
          dateTime={item.createdAt}
          title={formatIstDateTime(item.createdAt)}
          className="whitespace-nowrap text-muted-foreground"
        >
          {relativeTime(item.createdAt)}
        </time>
      ),
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-5">
      <section
        aria-label="Filters"
        className="grid grid-cols-1 gap-4 rounded-xl border bg-card p-4 shadow-card sm:grid-cols-2 lg:grid-cols-3"
      >
        <Field>
          <FieldLabel htmlFor="audit-module">Area</FieldLabel>
          <Select
            id="audit-module"
            value={module}
            onChange={(e) => setModule(e.target.value as '' | AuditModule)}
          >
            <option value="">All areas</option>
            {AUDIT_MODULES.map((value) => (
              <option key={value} value={value}>
                {MODULE_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="audit-entity">Record type</FieldLabel>
          <Select
            id="audit-entity"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value as '' | AuditEntityType)}
          >
            <option value="">All records</option>
            {AUDIT_ENTITY_TYPES.map((value) => (
              <option key={value} value={value}>
                {ENTITY_LABEL[value]}
              </option>
            ))}
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="audit-actor">Actor email</FieldLabel>
          <Input
            id="audit-actor"
            type="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={actorEmail}
            onChange={(e) => setActorEmail(e.target.value)}
            placeholder="name@company.com"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="audit-action">Action</FieldLabel>
          <Input
            id="audit-action"
            autoCapitalize="none"
            spellCheck={false}
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. auth.login"
            className="font-mono text-sm"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field>
            <FieldLabel htmlFor="audit-from">From</FieldLabel>
            <Input
              id="audit-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="audit-to">To</FieldLabel>
            <Input
              id="audit-to"
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              aria-invalid={rangeInvalid ? true : undefined}
            />
          </Field>
        </div>
        <div className="flex items-end">
          <Button variant="ghost" onClick={reset} disabled={!filtered} className="w-full sm:w-auto">
            <RotateCcw aria-hidden /> Reset filters
          </Button>
        </div>
      </section>

      <DataTable
        caption="Audit log"
        columns={columns}
        rows={rows}
        rowKey={(item) => item.id}
        loading={logs.isPending}
        empty={
          <EmptyState
            icon={<ScrollText />}
            title={filtered ? 'No events match' : 'No events yet'}
            description={
              filtered
                ? 'Widen the date range or clear a filter.'
                : 'Sign-ins, user changes and edits to clients and master data will appear here.'
            }
          />
        }
      />
      {logs.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          loading={logs.isFetchingNextPage}
          onClick={() => void logs.fetchNextPage()}
        >
          Load older events
        </Button>
      ) : null}

      {open ? <AuditEntryDialog item={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

const CHANGE_STYLE: Record<DiffRow['change'], string> = {
  added: 'bg-success-soft/60',
  removed: 'bg-destructive-soft/60',
  changed: 'bg-accent-soft/60',
  same: '',
};
const CHANGE_LABEL: Record<DiffRow['change'], string> = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  same: 'Unchanged',
};

function AuditEntryDialog({ item, onClose }: { item: AuditLogItem; onClose: () => void }) {
  const actor = actorLabel(item);
  const diff = diffSnapshots(item.before, item.after);
  const meta: [string, string][] = [
    ['When (IST)', formatIstDateTime(item.createdAt)],
    ['Actor', actor.secondary ? `${actor.primary} · ${actor.secondary}` : actor.primary],
    [
      'Record',
      `${ENTITY_LABEL[item.entityType as AuditEntityType] ?? item.entityType}${item.entityId ? ` · ${item.entityId}` : ''}`,
    ],
    ['IP address', item.ip ?? '—'],
    ['Device', describeDevice(item.userAgent)],
    ['Request ID', item.requestId ?? '—'],
  ];

  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent wide>
        <DialogHeader
          title={item.action}
          description="Audit entries cannot be edited or deleted."
        />
        <DialogBody className="grid gap-6">
          <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            {meta.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {label}
                </dt>
                <dd className="mt-0.5 break-words">{value}</dd>
              </div>
            ))}
          </dl>

          <section aria-labelledby="audit-changes" className="grid gap-3">
            <h3 id="audit-changes" className="text-sm font-semibold">
              Recorded values
            </h3>
            {diff.length === 0 ? (
              <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                No values were recorded for this event.
              </p>
            ) : (
              <div className="overflow-hidden rounded-lg border">
                <table className="w-full table-fixed border-collapse text-left text-sm">
                  <caption className="sr-only">Before and after values</caption>
                  <thead>
                    <tr className="border-b bg-subtle text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      <th scope="col" className="w-[28%] px-3 py-2">
                        Field
                      </th>
                      <th scope="col" className="px-3 py-2">
                        Before
                      </th>
                      <th scope="col" className="px-3 py-2">
                        After
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.map((row) => (
                      <tr
                        key={row.key}
                        className={cn('border-b align-top last:border-0', CHANGE_STYLE[row.change])}
                      >
                        <th scope="row" className="px-3 py-2.5 font-medium">
                          <span className="block break-words">{row.key}</span>
                          {row.change !== 'same' ? (
                            <span className="text-xs font-normal text-muted-foreground">
                              {CHANGE_LABEL[row.change]}
                            </span>
                          ) : null}
                        </th>
                        <td className="px-3 py-2.5 font-mono text-xs break-words text-muted-foreground">
                          {row.before ?? '—'}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-xs break-words">
                          {row.after ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
