'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { Alert, Button, cn, Skeleton } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { ListTodo, Plus } from 'lucide-react';
import { useState } from 'react';
import { TaskDialog } from './task-dialog';
import { TASKS_KEY, TaskList } from './task-list';

const VIEWS = [
  { key: 'mine-open', label: 'My tasks', scope: 'mine', status: 'open' },
  { key: 'created-open', label: 'Given to others', scope: 'created', status: 'open' },
  { key: 'mine-done', label: 'Done', scope: 'mine', status: 'done' },
] as const;

/** FR-REC-15: the person's tasks, overdue first. */
export function MyTasks() {
  const api = useApiClient();
  const [view, setView] = useState<(typeof VIEWS)[number]>(VIEWS[0]);
  const [adding, setAdding] = useState(false);
  const query = useQuery({
    queryKey: [...TASKS_KEY, view.scope, view.status],
    queryFn: () => api.internal.tasks.list({ scope: view.scope, status: view.status }),
  });

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Tasks"
          description="Calls, follow-ups and reminders. We remind you when each falls due."
        />
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden /> New task
        </Button>
      </div>
      <div role="tablist" aria-label="Which tasks" className="flex gap-1 border-b">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={view.key === v.key}
            onClick={() => setView(v)}
            className={cn(
              '-mb-px border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              view.key === v.key
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {v.label}
          </button>
        ))}
      </div>
      {query.isPending ? (
        <Skeleton className="h-40" aria-busy aria-label="Loading tasks" />
      ) : query.isError ? (
        <Alert tone="error" title="Tasks could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed bg-card px-6 py-14 text-center">
          <ListTodo className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">Nothing here</p>
          <p className="max-w-sm text-sm text-muted-foreground">
            Add a task, or create one from a candidate in the pipeline.
          </p>
        </div>
      ) : (
        <TaskList tasks={query.data} />
      )}
      <TaskDialog open={adding} onOpenChange={setAdding} onCreated={() => void query.refetch()} />
    </div>
  );
}
