'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import { Alert, Badge, cn, Skeleton } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, MessagesSquare } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ConversationThread } from './conversation-thread';

const LIST_KEY = ['conversation', 'mine'] as const;
const threadKey = (id: string) => ['conversation', 'candidate', id] as const;

/** FR-CAN-14: the candidate's conversations with our team, one per application. */
export function MyMessages() {
  const api = useApiClient();
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get('application');
  const list = useQuery({ queryKey: LIST_KEY, queryFn: () => api.candidate.conversations.list() });

  return (
    <div className="grid gap-6">
      <PageHeading
        title="Messages"
        description="Talk to your recruiter about any of your applications."
      />
      {list.isPending ? (
        <Skeleton className="h-64" aria-busy aria-label="Loading conversations" />
      ) : list.isError ? (
        <Alert tone="error" title="Your messages could not be loaded">
          {describeError(list.error)}
        </Alert>
      ) : list.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <MessagesSquare className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No conversations yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Apply to a job, then message your recruiter about it here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-[18rem_minmax(0,1fr)]">
          <ul
            className={cn('grid content-start gap-1.5', selected ? 'hidden md:grid' : '')}
            aria-label="Conversations"
          >
            {list.data.map((c) => (
              <li key={c.applicationId}>
                <button
                  type="button"
                  onClick={() => router.replace(`?application=${c.applicationId}`)}
                  aria-current={selected === c.applicationId ? 'true' : undefined}
                  className={cn(
                    'grid w-full gap-0.5 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-subtle',
                    selected === c.applicationId && 'border-primary/50 bg-primary-soft/40',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{c.job.title}</span>
                    {c.unread > 0 ? <Badge tone="accent">{c.unread} new</Badge> : null}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {c.job.company ?? 'Confidential company'}
                  </span>
                  <span className="truncate text-sm text-muted-foreground">
                    {c.lastMessage
                      ? `${c.lastMessage.from === 'candidate' ? 'You: ' : ''}${c.lastMessage.body || 'File'} · ${relativeTime(c.lastMessage.at)}`
                      : 'No messages yet'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className={cn('min-w-0', selected ? '' : 'hidden md:block')}>
            {selected ? (
              <Thread applicationId={selected} />
            ) : (
              <p className="rounded-2xl border border-dashed p-10 text-center text-sm text-muted-foreground">
                Choose a conversation.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Thread({ applicationId }: { applicationId: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: threadKey(applicationId),
    queryFn: async () => {
      const thread = await api.candidate.conversations.thread(applicationId);
      // Opening the thread marks replies read; refresh the unread counts.
      void queryClient.invalidateQueries({ queryKey: LIST_KEY });
      return thread;
    },
    refetchInterval: 30_000,
  });
  if (query.isPending) return <Skeleton className="h-64" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This conversation could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const c = query.data;
  return (
    <section
      className="grid gap-3 rounded-2xl border bg-card p-4"
      aria-label={`About ${c.job.title}`}
    >
      <div className="flex items-center gap-2">
        <Link href="/account/messages" className="md:hidden" aria-label="All conversations">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{c.job.title}</h2>
          <p className="truncate text-sm text-muted-foreground">
            {c.job.company ?? 'Confidential company'}
          </p>
        </div>
      </div>
      <ConversationThread
        side="candidate"
        conversation={c}
        onPost={async (body, file) => {
          queryClient.setQueryData(
            threadKey(applicationId),
            await api.candidate.conversations.post(applicationId, body, file),
          );
          void queryClient.invalidateQueries({ queryKey: LIST_KEY });
        }}
        onDownload={(id) => api.candidate.conversations.download(id)}
      />
    </section>
  );
}
