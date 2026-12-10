'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { NotificationPreferences } from '@recruit/contracts';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Switch,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { describeError } from '../lib/errors';

const CHANNELS: { key: keyof NotificationPreferences; label: string; description: string }[] = [
  {
    key: 'email',
    label: 'Email',
    description: 'Updates on your applications, interviews and offers.',
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    description: 'Time-sensitive messages: sharing requests, interview times and offers.',
  },
  { key: 'sms', label: 'SMS', description: 'Short texts from your recruiter.' },
];

const KEY = ['notification-preferences'] as const;

/** FR-CAN-09: which channels the person wants besides the in-app bell. */
export function NotificationPreferencesCard() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: KEY, queryFn: () => api.notifications.preferences() });

  async function change(key: keyof NotificationPreferences, value: boolean) {
    if (!query.data) return;
    const next = { ...query.data, [key]: value };
    queryClient.setQueryData(KEY, next);
    try {
      queryClient.setQueryData(KEY, await api.notifications.savePreferences(next));
      toast.success('Saved');
    } catch (e) {
      queryClient.setQueryData(KEY, query.data);
      toast.error(describeError(e));
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>
          You always see updates in the bell at the top. Choose where else we reach you.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-1">
        {query.isPending ? (
          <Skeleton className="h-28" />
        ) : query.isError ? (
          <p className="text-sm text-destructive">{describeError(query.error)}</p>
        ) : (
          CHANNELS.map((c) => (
            <label
              key={c.key}
              htmlFor={`pref-${c.key}`}
              className="flex cursor-pointer items-center justify-between gap-4 rounded-lg px-1 py-3"
            >
              <span className="grid gap-0.5">
                <span className="text-sm font-semibold">{c.label}</span>
                <span className="text-sm text-muted-foreground">{c.description}</span>
              </span>
              <Switch
                id={`pref-${c.key}`}
                checked={query.data[c.key]}
                onCheckedChange={(v) => void change(c.key, v)}
              />
            </label>
          ))
        )}
      </CardContent>
    </Card>
  );
}
