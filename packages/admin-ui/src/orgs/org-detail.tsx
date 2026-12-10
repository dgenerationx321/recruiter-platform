'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import type { OrgDetail, OrgStatus } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeft, ChevronDown, Pause, PencilLine, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { ClientInvoicesCard } from '../billing/client-invoices-card';
import { ContractsCard } from './contracts-card';
import { StageNamesCard } from './stage-names-card';
import { ConfirmDialog } from '../layout/confirm-dialog';
import { roleOptionsFor } from '../users/role-options';
import { UsersManager } from '../users/users-manager';
import { OrgStatusBadge } from './org-status';
import { ORGS_KEY } from './orgs-list';

export const orgKey = (id: string) => [...ORGS_KEY, 'detail', id] as const;

const STATUS_ACTIONS: Record<
  OrgStatus,
  { to: OrgStatus; label: string; icon: ReactNode; confirm: string; destructive?: boolean }[]
> = {
  active: [
    {
      to: 'on_hold',
      label: 'Put on hold',
      icon: <Pause aria-hidden />,
      confirm:
        'Their users can still sign in. Use this while hiring is paused or terms are being renegotiated.',
    },
    {
      to: 'archived',
      label: 'Archive client',
      icon: <Archive aria-hidden />,
      confirm:
        'All of their users are signed out at once and cannot sign in until you restore the client. Nothing is deleted.',
      destructive: true,
    },
  ],
  on_hold: [
    {
      to: 'active',
      label: 'Resume',
      icon: <RotateCcw aria-hidden />,
      confirm: 'The client becomes active again.',
    },
    {
      to: 'archived',
      label: 'Archive client',
      icon: <Archive aria-hidden />,
      confirm:
        'All of their users are signed out at once and cannot sign in until you restore the client. Nothing is deleted.',
      destructive: true,
    },
  ],
  archived: [
    {
      to: 'active',
      label: 'Restore client',
      icon: <RotateCcw aria-hidden />,
      confirm: 'Their users can sign in again with their existing passwords.',
    },
  ],
};

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-[15px] break-words">{children}</dd>
    </div>
  );
}

/** A client's profile, status controls and users (FR-ADM-01, FR-CLI-01). */
export function OrgDetailView({
  id,
  canManage,
  basePath = '/admin/orgs',
}: {
  id: string;
  canManage: boolean;
  basePath?: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const org = useQuery({ queryKey: orgKey(id), queryFn: () => api.admin.orgs.get(id) });
  const [statusChange, setStatusChange] = useState<
    (typeof STATUS_ACTIONS)[OrgStatus][number] | null
  >(null);

  const changeStatus = useMutation({
    mutationFn: (to: OrgStatus) =>
      api.admin.orgs.update(id, { version: (org.data as OrgDetail).version, status: to }),
    onSuccess: (updated) => {
      queryClient.setQueryData(orgKey(id), updated);
      void queryClient.invalidateQueries({ queryKey: ORGS_KEY });
      toast.success(
        `${updated.name} is now ${updated.status === 'on_hold' ? 'on hold' : updated.status}`,
      );
      setStatusChange(null);
    },
    onError: (e) => toast.error(describeError(e)),
  });

  if (org.isPending) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-48" />
      </div>
    );
  }
  if (org.isError) return <Alert tone="error">{describeError(org.error)}</Alert>;

  const data = org.data;
  const address = data.billingAddress;

  return (
    <div className="grid gap-8">
      <div className="grid gap-4">
        <Link
          href={basePath}
          className="inline-flex items-center gap-1.5 justify-self-start rounded text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> All clients
        </Link>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="grid gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-[1.75rem]">
                {data.name}
              </h1>
              <OrgStatusBadge status={data.status} />
            </div>
            <p className="text-[15px] text-muted-foreground">
              {data.accountManager
                ? `Managed by ${data.accountManager.fullName ?? data.accountManager.email}`
                : 'No account manager yet'}{' '}
              · Added {relativeTime(data.createdAt)}
            </p>
          </div>
          {canManage ? (
            <div className="flex gap-2">
              <Button asChild variant="outline">
                <Link href={`${basePath}/${id}/edit`}>
                  <PencilLine aria-hidden /> Edit
                </Link>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline">
                    Status <ChevronDown aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {STATUS_ACTIONS[data.status].map((action) => (
                    <DropdownMenuItem
                      key={action.to}
                      onSelect={() => setStatusChange(action)}
                      className={
                        action.destructive ? 'text-destructive [&_svg]:text-destructive' : undefined
                      }
                    >
                      {action.icon} {action.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </div>
        {data.status === 'archived' ? (
          <Alert tone="warning" title="This client is archived">
            Their users cannot sign in, and new invites are blocked. Restore the client to allow
            access again.
          </Alert>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="Registered name">
              {data.legalName ?? <span className="text-muted-foreground">Not added</span>}
            </Detail>
            <Detail label="GSTIN">
              {data.gstin ? (
                <span className="font-mono text-[14px] tracking-wide">{data.gstin}</span>
              ) : (
                <span className="text-muted-foreground">Not added</span>
              )}
            </Detail>
            <Detail label="Website">
              {data.website ? (
                <a
                  href={data.website}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary hover:underline"
                >
                  {data.website.replace(/^https?:\/\//, '')}
                </a>
              ) : (
                <span className="text-muted-foreground">Not added</span>
              )}
            </Detail>
            <Detail label="Billing address">
              {address ? (
                <>
                  {address.line1}
                  {address.line2 ? `, ${address.line2}` : ''}
                  <br />
                  {address.city}, {address.state} {address.pincode}
                </>
              ) : (
                <span className="text-muted-foreground">Not added</span>
              )}
            </Detail>
          </dl>
        </CardContent>
      </Card>

      <section className="grid gap-4" aria-labelledby="client-users-heading">
        <div className="grid gap-1">
          <h2 id="client-users-heading" className="text-lg font-semibold tracking-tight">
            Client users
          </h2>
          <p className="text-sm text-muted-foreground">
            People at {data.name} who use the client portal. Start with their HR admin; they can
            invite the rest of their team.
          </p>
        </div>
        <UsersManager
          api={api.admin.orgUsers(id)}
          queryKey={['users', 'org', id]}
          roleOptions={roleOptionsFor('client')}
          canManage={canManage && data.status !== 'archived'}
          noun="client user"
          inviteHint="Invite their HR admin first. They get an email to set a password and can invite hiring managers and interviewers."
        />
      </section>

      <ContractsCard orgId={id} />

      <ClientInvoicesCard orgId={id} />

      <StageNamesCard orgId={id} canManage={canManage} />

      {statusChange ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setStatusChange(null)}
          title={`${statusChange.label}?`}
          description={statusChange.confirm}
          confirmLabel={statusChange.label}
          destructive={statusChange.destructive}
          loading={changeStatus.isPending}
          onConfirm={() => changeStatus.mutate(statusChange.to)}
        />
      ) : null}
    </div>
  );
}
