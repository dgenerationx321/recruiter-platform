'use client';

import { describeError, relativeTime } from '@recruit/auth-ui';
import { type Conversation, CONVERSATION_LIMITS, type FileDownload } from '@recruit/contracts';
import { Alert, Button, cn, Textarea, toast } from '@recruit/ui';
import { CheckCheck, FileText, Paperclip, Send, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

const ACCEPT =
  '.pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * FR-CAN-14: a conversation, newest at the bottom, with a composer. `side` is who is reading:
 * their own posts sit on the right.
 */
export function ConversationThread({
  conversation: c,
  side,
  onPost,
  onDownload,
  compact = false,
}: {
  conversation: Conversation;
  side: 'candidate' | 'team';
  onPost: (body: string, file: File | null) => Promise<void>;
  onDownload: (messageId: string) => Promise<FileDownload>;
  compact?: boolean;
}) {
  const id = useId();
  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLLIElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [c.messages.length]);

  async function send() {
    if (!body.trim() && !file) return;
    if (file && file.size > CONVERSATION_LIMITS.attachmentBytes) {
      setError('Attach a file up to 5 MB');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onPost(body.trim(), file);
      setBody('');
      setFile(null);
      if (fileRef.current) fileRef.current.value = '';
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function download(messageId: string) {
    try {
      const link = await onDownload(messageId);
      window.location.assign(link.url);
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <div className="grid gap-3">
      {c.messages.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {side === 'candidate'
            ? 'Ask your recruiter anything about this role.'
            : 'No messages yet. Write to the candidate here; they reply from their portal.'}
        </p>
      ) : (
        <ol
          className={cn('grid gap-2 overflow-y-auto pr-1', compact ? 'max-h-80' : 'max-h-[60vh]')}
          aria-label="Messages"
        >
          {c.messages.map((m) => {
            const mine = m.from === side;
            return (
              <li key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'grid max-w-[85%] gap-1 rounded-2xl px-3.5 py-2.5 text-sm',
                    mine
                      ? 'rounded-br-md bg-primary text-primary-foreground'
                      : 'rounded-bl-md bg-muted',
                  )}
                >
                  {mine ? null : (
                    <span className="text-xs font-semibold opacity-80">
                      {m.author ?? (m.from === 'team' ? 'Recruiter' : 'Candidate')}
                    </span>
                  )}
                  {m.body ? <p className="whitespace-pre-line break-words">{m.body}</p> : null}
                  {m.attachment ? (
                    <button
                      type="button"
                      onClick={() => void download(m.id)}
                      disabled={m.attachment.scanStatus === 'pending'}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs underline-offset-2 hover:underline disabled:cursor-default disabled:no-underline',
                        mine ? 'border-primary-foreground/30' : 'border-border bg-card',
                      )}
                    >
                      <FileText className="size-4 shrink-0" aria-hidden />
                      <span className="truncate">{m.attachment.name}</span>
                      {m.attachment.scanStatus === 'pending' ? (
                        <span className="shrink-0 opacity-80">· checking</span>
                      ) : null}
                    </button>
                  ) : null}
                  <span className="flex items-center gap-1 justify-self-end text-[11px] opacity-70">
                    {relativeTime(m.createdAt)}
                    {mine && m.read ? <CheckCheck className="size-3.5" aria-label="Seen" /> : null}
                  </span>
                </div>
              </li>
            );
          })}
          <li ref={endRef} aria-hidden />
        </ol>
      )}

      {c.canPost ? (
        <div className="grid gap-2 rounded-xl border bg-card p-2">
          {error ? (
            <Alert tone="error" title="Not sent">
              {error}
            </Alert>
          ) : null}
          <label htmlFor={`${id}-body`} className="sr-only">
            Message
          </label>
          <Textarea
            id={`${id}-body`}
            rows={compact ? 2 : 3}
            maxLength={CONVERSATION_LIMITS.bodyChars}
            placeholder={
              side === 'candidate' ? 'Write to your recruiter…' : 'Write to the candidate…'
            }
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void send();
            }}
            className="border-0 shadow-none focus-visible:ring-0"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <input
                ref={fileRef}
                id={`${id}-file`}
                type="file"
                accept={ACCEPT}
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <Button variant="ghost" size="sm" asChild>
                <label htmlFor={`${id}-file`} className="cursor-pointer">
                  <Paperclip aria-hidden /> Attach
                </label>
              </Button>
              {file ? (
                <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                  <span className="truncate">{file.name}</span>
                  <button
                    type="button"
                    aria-label="Remove attachment"
                    onClick={() => {
                      setFile(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </span>
              ) : null}
            </div>
            <Button
              size="sm"
              loading={busy}
              disabled={!body.trim() && !file}
              onClick={() => void send()}
            >
              <Send aria-hidden /> Send
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          This application is closed, so the conversation is read-only.
        </p>
      )}
    </div>
  );
}
