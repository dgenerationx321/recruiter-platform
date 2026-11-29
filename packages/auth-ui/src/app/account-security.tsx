'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { SessionSummary } from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Laptop, Smartphone } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { describeError } from '../lib/errors';
import { describeDevice, isMobileAgent, relativeTime } from '../lib/format';

const SESSIONS_KEY = ['auth', 'sessions'] as const;

/** FR-PLT-01: devices signed in to this account, with sign-out per device and everywhere. */
export function AccountSecurity({ signInHref }: { signInHref: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [confirmAll, setConfirmAll] = useState(false);

  const sessions = useQuery({ queryKey: SESSIONS_KEY, queryFn: () => api.auth.sessions() });

  const revoke = useMutation({
    mutationFn: (id: string) => api.auth.revokeSession(id),
    onSuccess: () => {
      toast.success('Device signed out');
      void queryClient.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
    onError: (e) => toast.error(describeError(e)),
  });

  const revokeAll = useMutation({
    mutationFn: () => api.auth.revokeAllSessions(),
    onSuccess: () => {
      queryClient.clear();
      router.replace(signInHref);
    },
    onError: (e) => toast.error(describeError(e)),
  });

  const list = sessions.data ?? [];
  const others = list.filter((s) => !s.current).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you are signed in</CardTitle>
        <CardDescription>
          If you see a device you do not recognise, sign it out and change your password.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-3">
        {sessions.isPending ? (
          <div className="grid gap-3">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : sessions.isError ? (
          <Alert tone="error">{describeError(sessions.error)}</Alert>
        ) : (
          <ul className="divide-y rounded-lg border">
            {list.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                pending={revoke.isPending && revoke.variables === session.id}
                onRevoke={() => revoke.mutate(session.id)}
              />
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-col gap-3 rounded-lg border border-destructive/20 bg-destructive-soft/50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="grid gap-0.5">
            <p className="text-sm font-semibold">Sign out everywhere</p>
            <p className="text-sm text-muted-foreground">
              Ends{' '}
              {others > 0
                ? `this and ${others} other ${others === 1 ? 'session' : 'sessions'}`
                : 'this session'}
              .
            </p>
          </div>
          {confirmAll ? (
            <div className="flex gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfirmAll(false)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="sm"
                loading={revokeAll.isPending}
                onClick={() => revokeAll.mutate()}
              >
                Yes, sign out everywhere
              </Button>
            </div>
          ) : (
            <Button variant="outline" size="sm" onClick={() => setConfirmAll(true)}>
              Sign out of all devices
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function SessionRow({
  session,
  pending,
  onRevoke,
}: {
  session: SessionSummary;
  pending: boolean;
  onRevoke: () => void;
}) {
  const Icon = isMobileAgent(session.userAgent) ? Smartphone : Laptop;
  return (
    <li className="flex items-center gap-4 px-4 py-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          {describeDevice(session.userAgent)}
          {session.current ? <Badge tone="brand">This device</Badge> : null}
        </p>
        <p className="truncate text-sm text-muted-foreground">
          {session.ip ?? 'Unknown location'} · Active {relativeTime(session.lastUsedAt)} · Signed in{' '}
          {relativeTime(session.createdAt)}
        </p>
      </div>
      {session.current ? null : (
        <Button variant="outline" size="sm" loading={pending} onClick={onRevoke}>
          Sign out
        </Button>
      )}
    </li>
  );
}
