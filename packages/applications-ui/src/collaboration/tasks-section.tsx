'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import type { SubjectType } from '@recruit/contracts';
import { Button, Skeleton } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { TaskDialog } from './task-dialog';
import { TASKS_KEY, TaskList } from './task-list';

/** Open tasks about one application, job or candidate, and adding another. */
export function TasksSection({
  subject,
  label,
}: {
  subject: { type: SubjectType; id: string };
  label: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const query = useQuery({
    queryKey: [...TASKS_KEY, 'subject', subject.type, subject.id],
    queryFn: () =>
      api.internal.tasks.list({
        scope: 'subject',
        subjectType: subject.type,
        subjectId: subject.id,
      }),
  });
  return (
    <section className="grid gap-2" aria-labelledby="tasks-title">
      <div className="flex items-center justify-between gap-2">
        <h3 id="tasks-title" className="text-sm font-semibold">
          Tasks
        </h3>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Add task
        </Button>
      </div>
      {query.isPending ? (
        <Skeleton className="h-12" />
      ) : query.isError ? (
        <p className="text-sm text-destructive">{describeError(query.error)}</p>
      ) : query.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">No open tasks.</p>
      ) : (
        <TaskList tasks={query.data} showSubject={false} />
      )}
      <TaskDialog
        open={adding}
        onOpenChange={setAdding}
        subject={subject}
        subjectLabel={label}
        onCreated={() => void queryClient.invalidateQueries({ queryKey: TASKS_KEY })}
      />
    </section>
  );
}
