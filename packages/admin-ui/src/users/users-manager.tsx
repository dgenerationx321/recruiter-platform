'use client';

import type { UsersApi } from '@recruit/auth-client';
import { useMe } from '@recruit/auth-client/react';
import { describeError, initials, relativeTime } from '@recruit/auth-ui';
import type { UserListItem, UserStatus } from '@recruit/contracts';
import {
  Badge,
  Button,
  type Column,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Select,
  toast,
} from '@recruit/ui';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  MailPlus,
  MoreHorizontal,
  Search,
  ShieldCheck,
  ShieldOff,
  UserCheck,
  UserPlus,
  UserRoundPen,
  UserX,
  Users,
} from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { ConfirmDialog } from '../layout/confirm-dialog';
import { InviteUserDialog, type RoleOption } from './invite-user-dialog';
import { EditRolesDialog } from './edit-roles-dialog';

const STATUS_TONE: Record<UserStatus, 'success' | 'accent' | 'neutral'> = {
  active: 'success',
  invited: 'accent',
  disabled: 'neutral',
};
const STATUS_LABEL: Record<UserStatus, string> = {
  active: 'Active',
  invited: 'Invited',
  disabled: 'Deactivated',
};

type Pending =
  | { kind: 'roles'; user: UserListItem }
  | { kind: 'disable'; user: UserListItem }
  | { kind: 'enable'; user: UserListItem }
  | { kind: 'reset-mfa'; user: UserListItem };

/**
 * Users of one audience (staff, one client's users, or a client admin's own team) with search,
 * status filter, invite, role changes, deactivation and 2FA reset. The API decides who may do
 * what; `canManage` only hides controls that would be refused anyway.
 */
export function UsersManager({
  api,
  queryKey,
  roleOptions,
  canManage,
  noun = 'user',
  inviteHint,
}: {
  api: UsersApi;
  /** Distinguishes caches, e.g. ['users', 'internal'] or ['users', 'org', orgId]. */
  queryKey: readonly unknown[];
  roleOptions: RoleOption[];
  canManage: boolean;
  noun?: string;
  inviteHint?: string;
}) {
  const queryClient = useQueryClient();
  const me = useMe();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'' | UserStatus>('');
  const q = useDeferredValue(search.trim());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);

  const users = useInfiniteQuery({
    queryKey: [...queryKey, { q, status }],
    queryFn: ({ pageParam }) =>
      api.list({ q: q || undefined, status: status || undefined, cursor: pageParam, limit: 25 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = users.data?.pages.flatMap((page) => page.items) ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const action = useMutation({
    mutationFn: async (p: Pending) => {
      if (p.kind === 'disable')
        await api.update(p.user.id, { version: p.user.version, status: 'disabled' });
      if (p.kind === 'enable')
        await api.update(p.user.id, { version: p.user.version, status: 'active' });
      if (p.kind === 'reset-mfa') await api.resetMfa(p.user.id);
      return p;
    },
    onSuccess: (p) => {
      const name = p.user.fullName ?? p.user.email;
      toast.success(
        p.kind === 'disable'
          ? `${name} was deactivated and signed out everywhere`
          : p.kind === 'enable'
            ? `${name} can sign in again`
            : `Two-step verification was reset for ${name}`,
      );
      setPending(null);
      void refresh();
    },
    onError: (e) => toast.error(describeError(e)),
  });

  const resend = useMutation({
    mutationFn: (user: UserListItem) => api.resendInvite(user.id),
    onSuccess: (_, user) => toast.success(`A new invite was sent to ${user.email}`),
    onError: (e) => toast.error(describeError(e)),
  });

  const columns: Column<UserListItem>[] = [
    {
      key: 'person',
      header: 'Name',
      cell: (user) => (
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary"
            aria-hidden
          >
            {initials(user.fullName, user.email)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">
              {user.fullName ?? 'No name yet'}
              {user.id === me.data?.user.id ? (
                <span className="ml-1.5 font-normal text-muted-foreground">(you)</span>
              ) : null}
            </span>
            <span className="block truncate text-muted-foreground">{user.email}</span>
          </span>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Roles',
      cell: (user) => (
        <span className="inline-flex flex-wrap justify-end gap-1 md:justify-start">
          {user.roles.map((role) => (
            <Badge key={role.key} tone="brand">
              {role.name}
            </Badge>
          ))}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (user) => <Badge tone={STATUS_TONE[user.status]}>{STATUS_LABEL[user.status]}</Badge>,
    },
    {
      key: 'mfa',
      header: '2FA',
      hideOnMobile: true,
      cell: (user) =>
        user.mfaEnabled ? (
          <span className="inline-flex items-center gap-1.5 text-success">
            <ShieldCheck className="size-4" aria-hidden /> On
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <ShieldOff className="size-4" aria-hidden /> Not set up
          </span>
        ),
    },
    {
      key: 'last',
      header: 'Last sign-in',
      cell: (user) => (
        <span className="text-muted-foreground">
          {user.lastLoginAt ? relativeTime(user.lastLoginAt) : 'Never'}
        </span>
      ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right' as const,
            cell: (user: UserListItem) =>
              user.id === me.data?.user.id ? null : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Actions for ${user.fullName ?? user.email}`}
                    >
                      <MoreHorizontal aria-hidden />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setPending({ kind: 'roles', user })}>
                      <UserRoundPen aria-hidden /> Change roles
                    </DropdownMenuItem>
                    {user.status === 'invited' ? (
                      <DropdownMenuItem onSelect={() => resend.mutate(user)}>
                        <MailPlus aria-hidden /> Resend invite
                      </DropdownMenuItem>
                    ) : null}
                    {user.mfaEnabled ? (
                      <DropdownMenuItem onSelect={() => setPending({ kind: 'reset-mfa', user })}>
                        <KeyRound aria-hidden /> Reset two-step verification
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuSeparator />
                    {user.status === 'disabled' ? (
                      <DropdownMenuItem onSelect={() => setPending({ kind: 'enable', user })}>
                        <UserCheck aria-hidden /> Reactivate
                      </DropdownMenuItem>
                    ) : user.status === 'active' ? (
                      <DropdownMenuItem
                        onSelect={() => setPending({ kind: 'disable', user })}
                        className="text-destructive [&_svg]:text-destructive"
                      >
                        <UserX aria-hidden /> Deactivate
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              ),
          },
        ]
      : []),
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
            placeholder="Search by name or email"
            aria-label={`Search ${noun}s`}
            className="pl-9"
          />
        </div>
        <div className="flex gap-3">
          {/* min-w-0 lets the select shrink on 360px phones instead of widening the row. */}
          <div className="min-w-0 flex-1 sm:flex-none">
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as '' | UserStatus)}
              aria-label="Filter by status"
              className="sm:w-44"
            >
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="invited">Invited</option>
              <option value="disabled">Deactivated</option>
            </Select>
          </div>
          {canManage ? (
            <Button onClick={() => setInviteOpen(true)} className="shrink-0">
              <UserPlus aria-hidden /> Invite {noun}
            </Button>
          ) : null}
        </div>
      </div>

      <DataTable
        caption={`${noun}s`}
        columns={columns}
        rows={rows}
        rowKey={(user) => user.id}
        loading={users.isPending}
        empty={
          <EmptyState
            icon={<Users />}
            title={filtered ? `No ${noun}s match` : `No ${noun}s yet`}
            description={
              filtered
                ? 'Try a different name, email or status.'
                : (inviteHint ?? `Invite the first ${noun}. They get an email to set a password.`)
            }
            action={
              canManage && !filtered ? (
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus aria-hidden /> Invite {noun}
                </Button>
              ) : undefined
            }
          />
        }
      />

      {users.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          loading={users.isFetchingNextPage}
          onClick={() => void users.fetchNextPage()}
        >
          Load more
        </Button>
      ) : null}

      <InviteUserDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        api={api}
        roleOptions={roleOptions}
        noun={noun}
        onInvited={() => void refresh()}
      />
      {pending?.kind === 'roles' ? (
        <EditRolesDialog
          user={pending.user}
          api={api}
          roleOptions={roleOptions}
          onClose={() => setPending(null)}
          onSaved={() => void refresh()}
        />
      ) : null}
      {pending && pending.kind !== 'roles' ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={
            pending.kind === 'disable'
              ? `Deactivate ${pending.user.fullName ?? pending.user.email}?`
              : pending.kind === 'enable'
                ? `Reactivate ${pending.user.fullName ?? pending.user.email}?`
                : 'Reset two-step verification?'
          }
          description={
            pending.kind === 'disable'
              ? 'They are signed out on every device at once and cannot sign in until reactivated. Their records stay.'
              : pending.kind === 'enable'
                ? 'They can sign in again with their existing password and authenticator app.'
                : 'They are signed out everywhere and will set up an authenticator app again at their next sign-in. Use this when someone has lost their phone.'
          }
          confirmLabel={
            pending.kind === 'disable'
              ? 'Deactivate'
              : pending.kind === 'enable'
                ? 'Reactivate'
                : 'Reset 2FA'
          }
          destructive={pending.kind !== 'enable'}
          loading={action.isPending}
          onConfirm={() => action.mutate(pending)}
        />
      ) : null}
    </div>
  );
}
