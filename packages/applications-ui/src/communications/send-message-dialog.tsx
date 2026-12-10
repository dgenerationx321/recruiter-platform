'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  MESSAGE_CHANNEL_LABEL,
  MESSAGE_CHANNELS,
  MESSAGE_SKIP_LABEL,
  type MessageChannel,
  type SendMessagesResult,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  cn,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

/**
 * FR-REC-14: pick a template and send it to the chosen candidates. Placeholders are filled per
 * candidate; anyone we cannot reach on that channel is listed with the reason.
 */
export function SendMessageDialog({
  open,
  onOpenChange,
  jobId,
  applicationIds,
  onSent,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string;
  applicationIds: string[];
  onSent?: (result: SendMessagesResult) => void;
}) {
  const api = useApiClient();
  const [channel, setChannel] = useState<MessageChannel>('email');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendMessagesResult | null>(null);
  const templates = useQuery({
    queryKey: ['message-templates', 'active'],
    queryFn: () => api.internal.communications.templates(),
    enabled: open,
    staleTime: 60_000,
  });
  const shown = (templates.data ?? []).filter((t) => t.channel === channel);
  const chosen = shown.find((t) => t.id === templateId) ?? null;

  function close(o: boolean) {
    if (!o) {
      setResult(null);
      setTemplateId(null);
    }
    onOpenChange(o);
  }

  async function send() {
    if (!chosen) return;
    setBusy(true);
    try {
      const sent = await api.internal.communications.send(jobId, {
        templateId: chosen.id,
        applicationIds,
      });
      onSent?.(sent);
      if (sent.skipped.length === 0) {
        toast.success(
          sent.queued.length === 1 ? 'Message sent' : `${sent.queued.length} messages sent`,
        );
        close(false);
      } else {
        setResult(sent);
      }
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const count = applicationIds.length;
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent wide>
        <DialogHeader
          title={count === 1 ? 'Send a message' : `Message ${count} candidates`}
          description="Placeholders such as {{first_name}} are filled in for each candidate."
        />
        <DialogBody className="grid gap-4">
          {result ? (
            <Alert
              tone={result.queued.length > 0 ? 'warning' : 'error'}
              title={`${result.queued.length} sent, ${result.skipped.length} not sent`}
            >
              <ul className="list-disc pl-4">
                {Object.entries(
                  result.skipped.reduce<Record<string, number>>((acc, s) => {
                    acc[s.reason] = (acc[s.reason] ?? 0) + 1;
                    return acc;
                  }, {}),
                ).map(([reason, n]) => (
                  <li key={reason}>
                    {n} × {MESSAGE_SKIP_LABEL[reason as keyof typeof MESSAGE_SKIP_LABEL]}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : (
            <>
              <div
                role="tablist"
                aria-label="Channel"
                className="flex gap-1 rounded-lg bg-muted p-1"
              >
                {MESSAGE_CHANNELS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="tab"
                    aria-selected={channel === c}
                    onClick={() => {
                      setChannel(c);
                      setTemplateId(null);
                    }}
                    className={cn(
                      'flex-1 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors',
                      channel === c
                        ? 'bg-card shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {MESSAGE_CHANNEL_LABEL[c]}
                  </button>
                ))}
              </div>
              {templates.isPending ? (
                <Skeleton className="h-32" />
              ) : templates.isError ? (
                <Alert tone="error" title="Templates could not be loaded">
                  {describeError(templates.error)}
                </Alert>
              ) : shown.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No {MESSAGE_CHANNEL_LABEL[channel]} templates yet. A team lead can add them under
                  Admin → Message templates.
                </p>
              ) : (
                <div className="grid gap-3 md:grid-cols-[14rem_1fr]">
                  <ul className="grid content-start gap-1" aria-label="Templates">
                    {shown.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          aria-pressed={templateId === t.id}
                          onClick={() => setTemplateId(t.id)}
                          className={cn(
                            'w-full rounded-lg border px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-subtle',
                            templateId === t.id && 'border-primary/60 bg-primary-soft',
                          )}
                        >
                          {t.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="min-h-32 rounded-lg border bg-subtle p-3 text-sm">
                    {chosen ? (
                      <>
                        {chosen.subject ? (
                          <p className="mb-2 font-semibold">{chosen.subject}</p>
                        ) : null}
                        <p className="whitespace-pre-line">{chosen.body}</p>
                      </>
                    ) : (
                      <p className="text-muted-foreground">Pick a template to preview it.</p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={busy}>
            {result ? 'Done' : 'Cancel'}
          </Button>
          {result ? null : (
            <Button loading={busy} disabled={!chosen} onClick={() => void send()}>
              Send
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
