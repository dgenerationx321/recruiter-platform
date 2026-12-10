'use client';

import { useApiClient, useMe } from '@recruit/auth-client/react';
import { describeError } from '@recruit/auth-ui';
import {
  CreateTaskRequestSchema,
  type SubjectType,
  TASK_KIND_LABEL,
  TASK_KINDS,
  type TaskKind,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Textarea,
} from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { defaultSlotInput, istInputToIso } from '../interviews/format';

/** FR-REC-15: a new task for yourself or a colleague, optionally about something. */
export function TaskDialog({
  open,
  onOpenChange,
  subject,
  subjectLabel,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject?: { type: SubjectType; id: string } | undefined;
  subjectLabel?: string | undefined;
  onCreated: () => void;
}) {
  const api = useApiClient();
  const me = useMe();
  const id = useId();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<TaskKind>('call');
  const [due, setDue] = useState(defaultSlotInput(1, 10));
  const [assignee, setAssignee] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const people = useQuery({
    queryKey: ['task-assignees'],
    queryFn: () => api.internal.tasks.assignees(),
    enabled: open,
    staleTime: 5 * 60_000,
  });

  async function save() {
    const dueAt = istInputToIso(due);
    const parsed = CreateTaskRequestSchema.safeParse({
      title,
      kind,
      dueAt: dueAt ?? '',
      note,
      subject: subject ?? null,
      ...(assignee ? { assigneeId: assignee } : {}),
    });
    if (!parsed.success) {
      setErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [
            String(i.path[0]),
            i.path[0] === 'dueAt' ? 'Pick a due date and time' : i.message,
          ]),
        ),
      );
      return;
    }
    setErrors({});
    setBusy(true);
    setFailure(null);
    try {
      await api.internal.tasks.create(parsed.data);
      setTitle('');
      setNote('');
      setAssignee('');
      onCreated();
      onOpenChange(false);
    } catch (e) {
      setFailure(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const myId = me.data?.user.id;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader
          title="New task"
          description={
            subjectLabel ? `About ${subjectLabel}` : 'A reminder for you or a colleague.'
          }
        />
        <DialogBody className="grid gap-4">
          {failure ? (
            <Alert tone="error" title="The task was not saved">
              {failure}
            </Alert>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${id}-title`}>Task</FieldLabel>
            <Input
              id={`${id}-title`}
              value={title}
              maxLength={160}
              placeholder="e.g. Call back about notice period"
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={errors.title ? true : undefined}
            />
            <FieldError>{errors.title}</FieldError>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${id}-kind`}>Kind</FieldLabel>
              <Select
                id={`${id}-kind`}
                value={kind}
                onChange={(e) => setKind(e.target.value as TaskKind)}
              >
                {TASK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {TASK_KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-due`}>Due (IST)</FieldLabel>
              <Input
                id={`${id}-due`}
                type="datetime-local"
                value={due}
                onChange={(e) => setDue(e.target.value)}
                aria-invalid={errors.dueAt ? true : undefined}
              />
              <FieldError>{errors.dueAt}</FieldError>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-assignee`}>For</FieldLabel>
            <Select
              id={`${id}-assignee`}
              value={assignee}
              onChange={(e) => setAssignee(e.target.value)}
            >
              <option value="">Me</option>
              {(people.data ?? [])
                .filter((p) => p.id !== myId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName ?? p.email}
                  </option>
                ))}
            </Select>
            <FieldError>{errors.assigneeId}</FieldError>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-note`}>Note (optional)</FieldLabel>
            <Textarea
              id={`${id}-note`}
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Add task
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
