'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  MESSAGE_CHANNEL_LABEL,
  MESSAGE_STATUS_LABEL,
  type MessageStatus,
} from '@recruit/contracts';
import { Badge, Button, Skeleton } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, MessageCircle, Send, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { SendMessageDialog } from './send-message-dialog';

const STATUS_TONE: Record<MessageStatus, 'brand' | 'success' | 'neutral' | 'danger'> = {
  queued: 'neutral',
  sent: 'brand',
  delivered: 'success',
  failed: 'danger',
  skipped: 'neutral',
};
const ICON = { email: Mail, whatsapp: MessageCircle, sms: Smartphone } as const;

export const messagesKey = (applicationId: string) => ['messages', applicationId] as const;

/** FR-REC-14: what we sent this candidate about this job, and sending another. */
export function MessagesSection({
  applicationId,
  jobId,
}: {
  applicationId: string;
  jobId: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const canSend = useCan('communications.message.send');
  const [open, setOpen] = useState(false);
  const log = useQuery({
    queryKey: messagesKey(applicationId),
    queryFn: () => api.internal.communications.log(applicationId),
  });

  return (
    <section className="grid gap-2" aria-labelledby="messages-title">
      <div className="flex items-center justify-between gap-2">
        <h3 id="messages-title" className="text-sm font-semibold">
          Messages
        </h3>
        {canSend ? (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            <Send aria-hidden /> Send message
          </Button>
        ) : null}
      </div>
      {log.isPending ? (
        <Skeleton className="h-16" />
      ) : log.isError ? (
        <p className="text-sm text-destructive">{describeError(log.error)}</p>
      ) : log.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing sent yet.</p>
      ) : (
        <ol className="grid gap-2">
          {log.data.map((m) => {
            const Icon = ICON[m.channel];
            return (
              <li key={m.id} className="grid gap-1 rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-medium">
                    <Icon className="size-4 text-muted-foreground" aria-hidden />
                    {m.templateName ?? MESSAGE_CHANNEL_LABEL[m.channel]}
                  </span>
                  <Badge tone={STATUS_TONE[m.status]}>{MESSAGE_STATUS_LABEL[m.status]}</Badge>
                </div>
                {m.subject ? <p className="font-medium">{m.subject}</p> : null}
                <p className="line-clamp-3 whitespace-pre-line text-muted-foreground">{m.body}</p>
                <p className="text-xs text-muted-foreground">
                  To {m.to ?? '—'}
                  {m.sentBy?.fullName ? ` · by ${m.sentBy.fullName}` : ''} ·{' '}
                  {relativeTime(m.createdAt)}
                  {m.error ? ` · ${m.error}` : ''}
                </p>
              </li>
            );
          })}
        </ol>
      )}
      <SendMessageDialog
        open={open}
        onOpenChange={setOpen}
        jobId={jobId}
        applicationIds={[applicationId]}
        onSent={() => void queryClient.invalidateQueries({ queryKey: messagesKey(applicationId) })}
      />
    </section>
  );
}
