'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { NotificationItem } from '@recruit/contracts';
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { relativeTime } from '../lib/format';

const KEY = ['my-notifications'] as const;

/**
 * FR-PLT-02: the in-app inbox, in every portal's header. Polls once a minute; opening an item
 * marks it read and goes to its page.
 */
export function NotificationBell() {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api.notifications.list(),
    refetchInterval: 60_000,
  });
  const unread = query.data?.unread ?? 0;

  async function open(n: NotificationItem) {
    if (!n.read) {
      queryClient.setQueryData(KEY, await api.notifications.markRead({ ids: [n.id] }));
    }
    if (n.link) router.push(n.link);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative inline-flex size-10 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 ? (
          <span
            aria-hidden
            className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-bold text-destructive-foreground tabular-nums"
          >
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 max-w-[calc(100vw-2rem)]">
        <div className="flex items-center justify-between gap-2 pr-1">
          <DropdownMenuLabel>Notifications</DropdownMenuLabel>
          {unread > 0 ? (
            <button
              type="button"
              className="cursor-pointer rounded px-2 py-1 text-xs font-semibold text-primary hover:bg-muted"
              onClick={() => {
                void api.notifications
                  .markRead({ all: true })
                  .then((list) => queryClient.setQueryData(KEY, list));
              }}
            >
              Mark all read
            </button>
          ) : null}
        </div>
        <DropdownMenuSeparator />
        {(query.data?.items ?? []).length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {query.isPending ? 'Loading…' : 'You are all caught up.'}
          </p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {(query.data?.items ?? []).map((n) => (
              <DropdownMenuItem
                key={n.id}
                onSelect={() => void open(n)}
                className="flex flex-col items-start gap-0.5 py-2"
              >
                <span
                  className={cn(
                    'flex w-full items-start gap-2 text-sm',
                    n.read ? 'text-muted-foreground' : 'font-semibold',
                  )}
                >
                  {n.read ? null : (
                    <span
                      aria-label="Unread"
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
                    />
                  )}
                  <span className="min-w-0 flex-1">{n.title}</span>
                </span>
                {n.body ? (
                  <span className="line-clamp-2 text-xs text-muted-foreground">{n.body}</span>
                ) : null}
                <span className="text-[11px] text-muted-foreground">
                  {relativeTime(n.createdAt)}
                </span>
              </DropdownMenuItem>
            ))}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
