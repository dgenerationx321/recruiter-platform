'use client';

import { useApiClient } from '@recruit/auth-client/react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Copy } from 'lucide-react';
import { useState } from 'react';
import { describeError } from '../lib/errors';
import { relativeTime } from '../lib/format';

const KEY = ['me', 'calendar-feed'];

/**
 * FR-PLT-08: a private link that Google Calendar, Outlook or Apple Calendar subscribe to, so
 * interviews appear, move and disappear there on their own.
 */
export function CalendarFeedCard() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: KEY, queryFn: () => api.calendarFeed.status() });
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    try {
      const { token } = await api.calendarFeed.create();
      setUrl(api.calendarFeed.url(token));
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    try {
      await api.calendarFeed.revoke();
      setUrl(null);
      await queryClient.invalidateQueries({ queryKey: KEY });
      toast.success('Calendar link turned off');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Link copied');
    } catch {
      toast.error('Copy did not work; select the link and copy it');
    }
  }

  const webcal = url?.replace(/^https?:/, 'webcal:');
  return (
    <Card>
      <CardHeader>
        <CardTitle>Interviews in your calendar</CardTitle>
        <CardDescription>
          Subscribe once and your interviews show up in Google Calendar, Outlook or Apple Calendar,
          and stay up to date when they move or are cancelled.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {status.isPending ? (
          <Skeleton className="h-12" />
        ) : url && webcal ? (
          <>
            <div className="grid gap-1.5">
              <label htmlFor="calendar-url" className="text-sm font-medium">
                Your private calendar link
              </label>
              <div className="flex gap-2">
                <Input id="calendar-url" readOnly value={url} onFocus={(e) => e.target.select()} />
                <Button
                  variant="outline"
                  size="icon"
                  aria-label="Copy link"
                  onClick={() => void copy(url)}
                >
                  <Copy aria-hidden />
                </Button>
              </div>
              <p className="text-sm text-muted-foreground">
                Keep it to yourself: anyone with it can see your interviews. It is shown only now;
                you can always make a new one.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <a
                  href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Add to Google Calendar
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={webcal}>Open in Outlook or Apple Calendar</a>
              </Button>
            </div>
          </>
        ) : status.data?.active ? (
          <p className="text-sm text-muted-foreground">
            Your calendar link is on.{' '}
            {status.data.lastFetchedAt
              ? `Your calendar last checked it ${relativeTime(status.data.lastFetchedAt)}.`
              : 'No calendar has used it yet.'}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button loading={busy} onClick={() => void create()}>
            <CalendarPlus aria-hidden />{' '}
            {status.data?.active || url ? 'Make a new link' : 'Get a calendar link'}
          </Button>
          {status.data?.active ? (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={busy}
              onClick={() => void revoke()}
            >
              Turn off
            </Button>
          ) : null}
        </div>
        {status.data?.active && !url ? (
          <p className="text-xs text-muted-foreground">
            A new link stops the old one from working.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
