'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { Skeleton } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ConversationThread } from './conversation-thread';

const key = (applicationId: string) => ['conversation', 'team', applicationId] as const;

/** FR-CAN-14: the conversation with the candidate, in the drawer. */
export function ConversationSection({ applicationId }: { applicationId: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: key(applicationId),
    queryFn: () => api.internal.conversations.thread(applicationId),
    refetchInterval: 30_000,
  });
  return (
    <section className="grid gap-2" aria-labelledby="conversation-title">
      <h3 id="conversation-title" className="text-sm font-semibold">
        Conversation with the candidate
      </h3>
      {query.isPending ? (
        <Skeleton className="h-24" />
      ) : query.isError ? (
        <p className="text-sm text-destructive">{describeError(query.error)}</p>
      ) : (
        <ConversationThread
          compact
          side="team"
          conversation={query.data}
          onPost={async (body, file) => {
            queryClient.setQueryData(
              key(applicationId),
              await api.internal.conversations.post(applicationId, body, file),
            );
          }}
          onDownload={(id) => api.internal.conversations.download(id)}
        />
      )}
    </section>
  );
}
