'use client';

import { useApiClient } from '@recruit/auth-client/react';
import {
  CALENDAR_PROVIDER_LABEL,
  type CalendarConnectionItem,
  type CalendarSyncProvider,
} from '@recruit/contracts';
import {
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
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { describeError } from '../lib/errors';
import { relativeTime } from '../lib/format';

const KEY = ['me', 'calendar-connections'];

const RESULT: Record<string, { ok: boolean; message: string }> = {
  connected: { ok: true, message: 'Calendar connected' },
  cancelled: { ok: false, message: 'Calendar not connected: access was not granted' },
  error: { ok: false, message: 'The calendar could not be connected. Try again.' },
};

/**
 * FR-PLT-08: connect Google Calendar or Outlook. Interviews you are on then appear there and
 * move with every change, and your busy times warn others before they propose a clash.
 * Shown only when this site has a calendar app set up.
 */
export function CalendarConnectionsCard() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api.calendarConnections.list() });
  const [busy, setBusy] = useState<CalendarSyncProvider | null>(null);

  // Coming back from Google or Microsoft: say how it went, then tidy the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('calendar');
    if (!result) return;
    const r = RESULT[result];
    if (r) (r.ok ? toast.success : toast.error)(r.message);
    url.searchParams.delete('calendar');
    window.history.replaceState(null, '', url.toString());
  }, []);

  async function connect(provider: CalendarSyncProvider) {
    setBusy(provider);
    try {
      const url = new URL(window.location.href);
      url.search = '';
      const { authUrl } = await api.calendarConnections.start(provider, url.toString());
      window.location.assign(authUrl);
    } catch (e) {
      toast.error(describeError(e));
      setBusy(null);
    }
  }

  async function disconnect(provider: CalendarSyncProvider) {
    setBusy(provider);
    try {
      await api.calendarConnections.disconnect(provider);
      await queryClient.invalidateQueries({ queryKey: KEY });
      toast.success('Calendar disconnected');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(null);
    }
  }

  if (list.isPending) return <Skeleton className="h-32" aria-busy aria-label="Loading calendars" />;
  const offered = (list.data ?? []).filter((c) => c.configured || c.connection);
  if (offered.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Connected calendars</CardTitle>
        <CardDescription>
          Interviews you are on appear in your calendar and move with every change. Your busy times
          (never event details) help others avoid clashes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid divide-y">
          {offered.map((c) => (
            <ConnectionRow
              key={c.provider}
              item={c}
              busy={busy === c.provider}
              onConnect={() => void connect(c.provider)}
              onDisconnect={() => void disconnect(c.provider)}
            />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function ConnectionRow({
  item,
  busy,
  onConnect,
  onDisconnect,
}: {
  item: CalendarConnectionItem;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const c = item.connection;
  const label = CALENDAR_PROVIDER_LABEL[item.provider];
  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <CalendarCheck2 className="size-5 text-muted-foreground" aria-hidden />
      <div className="mr-auto grid min-w-0">
        <span className="font-medium">{label}</span>
        <span className="truncate text-muted-foreground">
          {c
            ? `${c.accountEmail ?? 'Connected'}${c.lastSyncedAt ? ` · synced ${relativeTime(c.lastSyncedAt)}` : ''}`
            : 'Not connected'}
        </span>
        {c?.status === 'needs_reconnect' ? (
          <span className="text-destructive">Access expired or was removed. Connect again.</span>
        ) : null}
      </div>
      {c ? (
        <Badge tone={c.status === 'active' ? 'success' : 'danger'}>
          {c.status === 'active' ? 'Connected' : 'Needs attention'}
        </Badge>
      ) : null}
      {!c || c.status === 'needs_reconnect' ? (
        item.configured ? (
          <Button size="sm" loading={busy} onClick={onConnect}>
            {c ? 'Reconnect' : `Connect ${label}`}
          </Button>
        ) : null
      ) : null}
      {c ? (
        <Button size="sm" variant="ghost" disabled={busy} onClick={onDisconnect}>
          Disconnect
        </Button>
      ) : null}
    </li>
  );
}
