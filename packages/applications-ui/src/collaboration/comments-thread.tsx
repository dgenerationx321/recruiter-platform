'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  COMMENT_LIMITS,
  type PersonRef,
  type SubjectType,
} from '@recruit/contracts';
import { Badge, Button, cn, Select, Skeleton, Switch, Textarea, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSign, Lock, Trash2, Users, X } from 'lucide-react';
import { useId, useState } from 'react';

/**
 * FR-PLT-06, FR-CLI-11: comments on an application, job or candidate. Our team sees internal
 * notes and the shared thread; clients see and write only the shared thread.
 */
export function CommentsThread({
  side,
  subject,
  title = 'Comments',
}: {
  side: 'team' | 'client';
  subject: { type: SubjectType; id: string };
  title?: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const calls = side === 'team' ? api.internal.comments : api.client.comments;
  const key = ['comments', side, subject.type, subject.id] as const;
  const id = useId();
  const query = useQuery({
    queryKey: key,
    queryFn: () => calls.thread({ subjectType: subject.type, subjectId: subject.id }),
  });
  const [body, setBody] = useState('');
  const [shared, setShared] = useState(false);
  const [mentions, setMentions] = useState<PersonRef[]>([]);
  const [busy, setBusy] = useState(false);

  async function post() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      queryClient.setQueryData(
        key,
        await calls.post({
          subject,
          body: body.trim(),
          visibility: side === 'client' || shared ? 'shared' : 'internal',
          mentionIds: mentions.map((m) => m.id),
        }),
      );
      setBody('');
      setMentions([]);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(commentId: string) {
    try {
      await calls.remove(commentId);
      void queryClient.invalidateQueries({ queryKey: key });
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <section className="grid gap-3" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="text-sm font-semibold">
        {title}
      </h3>
      {query.isPending ? (
        <Skeleton className="h-20" />
      ) : query.isError ? (
        <p className="text-sm text-destructive">{describeError(query.error)}</p>
      ) : (
        <>
          {query.data.comments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {side === 'client' ? 'Ask our team anything about this role.' : 'No comments yet.'}
            </p>
          ) : (
            <ol className="grid gap-2">
              {query.data.comments.map((c) => (
                <li
                  key={c.id}
                  className={cn(
                    'grid gap-1 rounded-xl border p-3 text-sm',
                    c.visibility === 'shared' ? 'bg-card' : 'bg-subtle',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-medium">
                      {c.author?.fullName ?? c.author?.email ?? 'Someone'}
                      {c.authorSide === 'client' && side === 'team' ? (
                        <Badge tone="accent">Client</Badge>
                      ) : null}
                      {side === 'team' ? (
                        c.visibility === 'shared' ? (
                          <Badge tone="brand">
                            <Users className="size-3" aria-hidden /> Shared with client
                          </Badge>
                        ) : (
                          <Badge>
                            <Lock className="size-3" aria-hidden /> Internal
                          </Badge>
                        )
                      ) : null}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      {relativeTime(c.createdAt)}
                      {c.can.delete ? (
                        <button
                          type="button"
                          aria-label="Delete comment"
                          onClick={() => void remove(c.id)}
                          className="rounded p-1 hover:bg-muted"
                        >
                          <Trash2 className="size-3.5" aria-hidden />
                        </button>
                      ) : null}
                    </span>
                  </div>
                  <p className="whitespace-pre-line break-words">{c.body}</p>
                  {c.mentions.length > 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Mentioned {c.mentions.map((m) => `@${m.fullName ?? m.email}`).join(', ')}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          )}

          <div className="grid gap-2 rounded-xl border bg-card p-2">
            <label htmlFor={`${id}-body`} className="sr-only">
              Comment
            </label>
            <Textarea
              id={`${id}-body`}
              rows={2}
              maxLength={COMMENT_LIMITS.bodyChars}
              placeholder={side === 'client' ? 'Write to our team…' : 'Add a comment…'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="border-0 shadow-none focus-visible:ring-0"
            />
            {mentions.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {mentions.map((m) => (
                  <span
                    key={m.id}
                    className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary-soft-foreground"
                  >
                    @{m.fullName ?? m.email}
                    <button
                      type="button"
                      aria-label={`Remove ${m.fullName ?? m.email}`}
                      onClick={() => setMentions((cur) => cur.filter((x) => x.id !== m.id))}
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-1 text-xs text-muted-foreground">
                  <AtSign className="size-3.5" aria-hidden />
                  <span className="sr-only">Mention someone</span>
                  <Select
                    value=""
                    onChange={(e) => {
                      const person = query.data.mentionable.find((p) => p.id === e.target.value);
                      if (person && !mentions.some((m) => m.id === person.id)) {
                        setMentions((cur) => [...cur, person]);
                      }
                    }}
                    className="h-8 w-40 text-xs"
                    aria-label="Mention someone"
                  >
                    <option value="">Mention…</option>
                    {query.data.mentionable.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName ?? p.email}
                      </option>
                    ))}
                  </Select>
                </label>
                {side === 'team' && query.data.canShare ? (
                  <label htmlFor={`${id}-share`} className="flex items-center gap-2 text-xs">
                    <Switch id={`${id}-share`} checked={shared} onCheckedChange={setShared} />
                    Share with client
                  </label>
                ) : null}
              </div>
              <Button size="sm" loading={busy} disabled={!body.trim()} onClick={() => void post()}>
                {side === 'team' && shared ? 'Post to client' : 'Post'}
              </Button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
