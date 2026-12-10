'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import type { PreScreenQuestion, PublicPreScreen } from '@recruit/contracts';
import { Alert, Button, Card, CardContent, cn, Input, Skeleton, Textarea } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCircle2, Clock3, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/** v2 pre-screen: the job's questions as a short chat, answered one at a time. */
export function PreScreenChat({ token }: { token: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const key = ['prescreen', token];
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.public.prescreen.view(token),
    retry: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLLIElement>(null);
  const turns = query.data?.transcript.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [turns]);

  if (query.isPending) return <Skeleton className="h-96" />;
  if (query.isError) {
    return (
      <Alert tone="error" title="This link does not work">
        It may have been replaced by a newer one. Ask your recruiter to send it again.
      </Alert>
    );
  }
  const p = query.data;
  const question = p.questions.find((q) => q.id === p.nextQuestionId) ?? null;

  async function answer(value: string) {
    if (!question) return;
    setBusy(true);
    setError(null);
    try {
      queryClient.setQueryData(
        key,
        await api.public.prescreen.answer(token, { questionId: question.id, answer: value }),
      );
    } catch (e) {
      setError(describeError(e));
      // Out of order or finished elsewhere: show the latest state.
      void queryClient.invalidateQueries({ queryKey: key });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <header className="grid gap-1">
        <p className="text-sm font-medium text-primary">{p.company ?? 'Screening questions'}</p>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{p.jobTitle}</h1>
        <Progress p={p} />
      </header>
      <Card>
        <CardContent className="p-0">
          <ol
            aria-live="polite"
            aria-label="Chat"
            className="grid max-h-[60dvh] gap-2 overflow-y-auto p-4 sm:p-5"
          >
            {p.transcript.map((t, i) => (
              <li
                key={i}
                className={cn(
                  'flex max-w-[85%] gap-2 text-[15px]',
                  t.role === 'bot' ? 'justify-self-start' : 'justify-self-end',
                )}
              >
                {t.role === 'bot' ? (
                  <Bot className="mt-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
                ) : null}
                <span
                  className={cn(
                    'rounded-2xl px-3.5 py-2',
                    t.role === 'bot'
                      ? 'rounded-tl-sm bg-muted'
                      : 'rounded-tr-sm bg-primary text-primary-foreground',
                  )}
                >
                  <span className="sr-only">{t.role === 'bot' ? 'Recruiter bot: ' : 'You: '}</span>
                  {t.text}
                </span>
              </li>
            ))}
            {error ? (
              <li className="flex max-w-[85%] gap-2 justify-self-start text-[15px]" role="alert">
                <Bot className="mt-2 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="rounded-2xl rounded-tl-sm bg-destructive-soft px-3.5 py-2 text-destructive">
                  {error}
                </span>
              </li>
            ) : null}
            <li ref={endRef} aria-hidden />
          </ol>
          <div className="border-t p-4 sm:p-5">
            {p.status === 'completed' ? (
              <p className="flex items-center gap-2 text-sm font-medium text-success">
                <CheckCircle2 className="size-4" aria-hidden /> Done. You can close this page.
              </p>
            ) : p.status === 'expired' ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Clock3 className="size-4" aria-hidden /> This link has expired. Ask your recruiter
                for a new one.
              </p>
            ) : question ? (
              <Reply
                key={question.id}
                question={question}
                busy={busy}
                onAnswer={(v) => void answer(v)}
              />
            ) : null}
          </div>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Your answers go to the recruiter for this role only. See our{' '}
        <a href="/privacy" className="underline">
          Privacy Notice
        </a>
        .
      </p>
    </div>
  );
}

function Progress({ p }: { p: PublicPreScreen }) {
  const total = p.questions.length;
  const done =
    p.status === 'completed' ? total : p.questions.findIndex((q) => q.id === p.nextQuestionId);
  const n = done < 0 ? total : done;
  return (
    <div className="grid gap-1">
      <span className="text-sm text-muted-foreground">
        {n} of {total} answered
      </span>
      <div
        role="progressbar"
        aria-label="Questions answered"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={n}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width]"
          style={{ width: `${(n / Math.max(total, 1)) * 100}%` }}
        />
      </div>
    </div>
  );
}

/** The input that fits the question: quick replies for yes/no and choices, a box otherwise. */
function Reply({
  question: q,
  busy,
  onAnswer,
}: {
  question: PreScreenQuestion;
  busy: boolean;
  onAnswer: (value: string) => void;
}) {
  const [value, setValue] = useState('');
  const skip = q.isRequired ? null : (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => onAnswer('')}>
      Skip
    </Button>
  );
  if (q.type === 'yes_no' || q.type === 'choice') {
    const options =
      q.type === 'yes_no'
        ? [
            { v: 'yes', l: 'Yes' },
            { v: 'no', l: 'No' },
          ]
        : q.options.map((o) => ({ v: o, l: o }));
    return (
      <div role="group" aria-label="Your answer" className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Button key={o.v} variant="outline" disabled={busy} onClick={() => onAnswer(o.v)}>
            {o.l}
          </Button>
        ))}
        {skip}
      </div>
    );
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onAnswer(value);
  };
  return (
    <form onSubmit={submit} className="flex items-end gap-2">
      <label htmlFor="prescreen-answer" className="sr-only">
        Your answer
      </label>
      {q.type === 'number' ? (
        <Input
          id="prescreen-answer"
          inputMode="decimal"
          autoFocus
          placeholder="Type a number"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      ) : (
        <Textarea
          id="prescreen-answer"
          rows={2}
          maxLength={2000}
          autoFocus
          placeholder="Type your answer"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <Button type="submit" size="icon" aria-label="Send answer" loading={busy}>
        <Send aria-hidden />
      </Button>
      {skip}
    </form>
  );
}
