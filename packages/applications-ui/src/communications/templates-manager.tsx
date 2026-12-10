'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import {
  MESSAGE_CHANNEL_LABEL,
  MESSAGE_CHANNELS,
  type MessageChannel,
  type MessageTemplate,
  MessageTemplateRequestSchema,
  TEMPLATE_BODY_LIMIT,
  TEMPLATE_VARIABLES,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Select,
  Skeleton,
  Textarea,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useId, useRef, useState } from 'react';

const KEY = ['message-templates', 'all'] as const;

/** FR-ADM-07: the shared library of email, WhatsApp and SMS templates. */
export function TemplatesManager() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<MessageTemplate | 'new' | null>(null);
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => api.internal.communications.templates({ includeArchived: 'true' }),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['message-templates'] });

  async function toggle(t: MessageTemplate) {
    try {
      await (t.isActive
        ? api.internal.communications.archiveTemplate(t.id)
        : api.internal.communications.restoreTemplate(t.id));
      refresh();
      toast.success(t.isActive ? 'Template archived' : 'Template restored');
    } catch (e) {
      toast.error(describeError(e));
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Message templates"
          description="Reusable emails, WhatsApp and SMS texts recruiters send from the pipeline."
        />
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden /> New template
        </Button>
      </div>
      {query.isPending ? (
        <Skeleton className="h-40" />
      ) : query.isError ? (
        <Alert tone="error" title="Templates could not be loaded">
          {describeError(query.error)}
        </Alert>
      ) : query.data.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          No templates yet. Start with an interest check or an interview reminder.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {query.data.map((t) => (
            <li
              key={t.id}
              className={`grid gap-2 rounded-2xl border bg-card p-4 ${t.isActive ? '' : 'opacity-70'}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">{t.name}</p>
                <span className="flex gap-1.5">
                  <Badge tone="brand">{MESSAGE_CHANNEL_LABEL[t.channel]}</Badge>
                  {t.isActive ? null : <Badge>Archived</Badge>}
                </span>
              </div>
              {t.subject ? <p className="text-sm font-medium">{t.subject}</p> : null}
              <p className="line-clamp-4 whitespace-pre-line text-sm text-muted-foreground">
                {t.body}
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
                <span className="text-xs text-muted-foreground">
                  Updated {relativeTime(t.updatedAt)}
                  {t.updatedBy?.fullName ? ` by ${t.updatedBy.fullName}` : ''}
                </span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(t)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void toggle(t)}>
                    {t.isActive ? 'Archive' : 'Restore'}
                  </Button>
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <TemplateDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        template={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          refresh();
          setEditing(null);
        }}
      />
    </div>
  );
}

function TemplateDialog({
  template,
  onClose,
  onSaved,
}: {
  template: MessageTemplate | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApiClient();
  const id = useId();
  const existing = template && template !== 'new' ? template : null;
  const [name, setName] = useState(existing?.name ?? '');
  const [channel, setChannel] = useState<MessageChannel>(existing?.channel ?? 'email');
  const [subject, setSubject] = useState(existing?.subject ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  function insert(variable: string) {
    const el = bodyRef.current;
    const token = `{{${variable}}}`;
    if (!el) {
      setBody((b) => b + token);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    setBody((b) => b.slice(0, start) + token + b.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save() {
    const parsed = MessageTemplateRequestSchema.safeParse({ name, channel, subject, body });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await (existing
        ? api.internal.communications.updateTemplate(existing.id, parsed.data)
        : api.internal.communications.createTemplate(parsed.data));
      toast.success('Template saved');
      onSaved();
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={template !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent wide>
        <DialogHeader
          title={existing ? 'Edit template' : 'New template'}
          description="Click a placeholder to insert it where the cursor is."
        />
        <DialogBody className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={errors.name ? true : undefined}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-channel`}>Channel</FieldLabel>
              <Select
                id={`${id}-channel`}
                value={channel}
                disabled={Boolean(existing)}
                onChange={(e) => setChannel(e.target.value as MessageChannel)}
              >
                {MESSAGE_CHANNELS.map((c) => (
                  <option key={c} value={c}>
                    {MESSAGE_CHANNEL_LABEL[c]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {channel === 'email' ? (
            <Field>
              <FieldLabel htmlFor={`${id}-subject`}>Subject</FieldLabel>
              <Input
                id={`${id}-subject`}
                value={subject}
                maxLength={150}
                onChange={(e) => setSubject(e.target.value)}
                aria-invalid={errors.subject ? true : undefined}
              />
              <FieldError>{errors.subject}</FieldError>
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${id}-body`}>Message</FieldLabel>
            <div className="flex flex-wrap gap-1.5" aria-label="Placeholders">
              {Object.entries(TEMPLATE_VARIABLES).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  title={label}
                  onClick={() => insert(v)}
                  className="rounded-md border bg-subtle px-2 py-0.5 font-mono text-xs hover:bg-muted"
                >
                  {`{{${v}}}`}
                </button>
              ))}
            </div>
            <Textarea
              ref={bodyRef}
              id={`${id}-body`}
              rows={channel === 'email' ? 9 : 5}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              aria-invalid={errors.body ? true : undefined}
            />
            <FieldDescription>
              {body.length} / {TEMPLATE_BODY_LIMIT[channel]} characters
            </FieldDescription>
            <FieldError>{errors.body}</FieldError>
          </Field>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save template
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
