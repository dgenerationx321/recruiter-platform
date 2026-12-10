'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  type ApplicationDetail,
  PRESCREEN_RECOMMENDATION_LABEL,
  PRESCREEN_STATUS_LABEL,
  type PreScreenStatus,
} from '@recruit/contracts';
import { Alert, Badge, Button, cn, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquareMore, Send } from 'lucide-react';
import { useState } from 'react';

const TONE: Record<PreScreenStatus, 'neutral' | 'brand' | 'accent' | 'success' | 'danger'> = {
  sent: 'brand',
  in_progress: 'accent',
  completed: 'success',
  expired: 'neutral',
  cancelled: 'neutral',
};

const RECOMMENDATION_TONE = { progress: 'success', review: 'accent', hold: 'danger' } as const;

/**
 * v2 pre-screen chat in the application drawer: send a sourced candidate the job's questions as
 * a short chat, then read the answers, the transcript and the summary.
 */
export function PreScreenSection({ detail: d }: { detail: ApplicationDetail }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const key = ['prescreen', d.id];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.internal.prescreen.get(d.id),
    // The summary arrives a moment after the candidate finishes.
    refetchInterval: (q) =>
      q.state.data?.status === 'completed' && !q.state.data.summary ? 4_000 : false,
  });
  const [busy, setBusy] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const canSend = d.can.logCall && d.status === 'active';

  async function send() {
    setBusy(true);
    try {
      queryClient.setQueryData(key, await api.internal.prescreen.send(d.id));
      toast.success('Pre-screen link sent');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  if (query.isPending)
    return <Skeleton className="h-16" aria-busy aria-label="Loading pre-screen" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="The pre-screen could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const p = query.data;
  // Applicants answered in the form; offer the chat to everyone else, or once one exists.
  if (!p && (!canSend || d.source === 'applied')) return null;

  return (
    <section className="grid gap-3" aria-labelledby="prescreen-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="prescreen-title" className="flex items-center gap-2 text-sm font-semibold">
          <MessageSquareMore className="size-4" aria-hidden /> Pre-screen chat
          {p ? <Badge tone={TONE[p.status]}>{PRESCREEN_STATUS_LABEL[p.status]}</Badge> : null}
        </h3>
        {canSend ? (
          <Button
            size="sm"
            variant={p ? 'outline' : 'default'}
            loading={busy}
            onClick={() => void send()}
          >
            <Send aria-hidden /> {p ? 'Send a new link' : 'Send pre-screen'}
          </Button>
        ) : null}
      </div>
      {!p ? (
        <p className="text-sm text-muted-foreground">
          Ask the job&apos;s screening questions in a two-minute chat. The candidate gets the link
          by email (and WhatsApp if they allow it); answers land here.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Sent {relativeTime(p.sentAt)}
            {p.completedAt
              ? ` · answered ${relativeTime(p.completedAt)}`
              : p.status === 'sent' || p.status === 'in_progress'
                ? ` · link works until ${new Date(p.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
                : ''}
          </p>
          {p.summary ? (
            <div className="grid gap-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={RECOMMENDATION_TONE[p.summary.recommendation]}>
                  {PRESCREEN_RECOMMENDATION_LABEL[p.summary.recommendation]}
                </Badge>
                <span className="text-xs text-muted-foreground">
                  {p.summaryMode === 'ai'
                    ? 'AI summary: check the answers before deciding'
                    : 'Summary from the must-have rules'}
                </span>
              </div>
              <p className="font-medium">{p.summary.headline}</p>
              {p.summary.strengths.length > 0 ? (
                <ul className="list-disc pl-5 text-muted-foreground">
                  {p.summary.strengths.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              ) : null}
              {p.summary.concerns.length > 0 ? (
                <div>
                  <p className="font-medium">To check</p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {p.summary.concerns.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : p.status === 'completed' ? (
            <p className="text-sm text-muted-foreground">Writing the summary…</p>
          ) : null}
          {p.transcript.length > 0 ? (
            <div className="grid gap-2">
              <Button
                variant="link"
                size="sm"
                className="justify-self-start"
                aria-expanded={showChat}
                onClick={() => setShowChat((v) => !v)}
              >
                {showChat ? 'Hide the chat' : 'Show the chat'}
              </Button>
              {showChat ? (
                <ol className="grid gap-1.5 rounded-lg bg-muted/40 p-3 text-sm">
                  {p.transcript.map((t, i) => (
                    <li
                      key={i}
                      className={cn(
                        'max-w-[85%] rounded-xl px-3 py-1.5',
                        t.role === 'bot'
                          ? 'justify-self-start bg-card'
                          : 'justify-self-end bg-primary-soft text-primary-soft-foreground',
                      )}
                    >
                      <span className="sr-only">{t.role === 'bot' ? 'Bot: ' : 'Candidate: '}</span>
                      {t.text}
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
