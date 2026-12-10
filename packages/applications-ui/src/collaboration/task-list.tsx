'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import { TASK_KIND_LABEL, type TaskItem } from '@recruit/contracts';
import { Badge, Button, Checkbox, cn, toast } from '@recruit/ui';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { istSlot } from '../interviews/format';

export const TASKS_KEY = ['tasks'] as const;

/** Tasks with a tick box to complete them; done ones can be reopened. */
export function TaskList({
  tasks,
  showSubject = true,
}: {
  tasks: TaskItem[];
  showSubject?: boolean;
}) {
  return (
    <ul className="grid gap-2">
      {tasks.map((t) => (
        <li key={t.id}>
          <TaskRow task={t} showSubject={showSubject} />
        </li>
      ))}
    </ul>
  );
}

function TaskRow({ task: t, showSubject }: { task: TaskItem; showSubject: boolean }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await fn();
      void queryClient.invalidateQueries({ queryKey: TASKS_KEY });
      toast.success(done);
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const done = t.status === 'done';
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-xl border bg-card p-3 text-sm',
        done && 'opacity-70',
      )}
    >
      <Checkbox
        aria-label={done ? `Reopen: ${t.title}` : `Mark done: ${t.title}`}
        checked={done}
        disabled={busy || !(t.can.complete || t.can.reopen)}
        onCheckedChange={(v) =>
          void run(
            () =>
              v === true ? api.internal.tasks.complete(t.id) : api.internal.tasks.reopen(t.id),
            v === true ? 'Done' : 'Reopened',
          )
        }
        className="mt-0.5"
      />
      <div className="grid min-w-0 flex-1 gap-0.5">
        <p className={cn('font-medium', done && 'line-through')}>{t.title}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className={t.overdue ? 'font-semibold text-destructive' : ''}>
            {t.overdue ? 'Overdue · ' : ''}
            {istSlot(t.dueAt, null)}
          </span>
          <Badge>{TASK_KIND_LABEL[t.kind]}</Badge>
          {t.automatic ? <Badge tone="accent">Automatic</Badge> : null}
          {t.assignee && t.createdBy && t.assignee.id !== t.createdBy.id ? (
            <span>
              {t.assignee.fullName} · from {t.createdBy.fullName}
            </span>
          ) : null}
        </p>
        {showSubject && t.subject ? (
          <Link href={t.subject.href} className="truncate text-xs text-primary hover:underline">
            {t.subject.label}
          </Link>
        ) : null}
        {t.note ? (
          <p className="whitespace-pre-line text-xs text-muted-foreground">{t.note}</p>
        ) : null}
      </div>
      {t.can.cancel ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() => void run(() => api.internal.tasks.cancel(t.id), 'Cancelled')}
        >
          Cancel
        </Button>
      ) : null}
    </div>
  );
}
