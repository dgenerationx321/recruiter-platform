'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading, relativeTime } from '@recruit/auth-ui';
import {
  WEBHOOK_EVENT_GROUPS,
  WEBHOOK_EVENT_LABEL,
  WEBHOOK_LIMITS,
  WEBHOOK_SIGNATURE_HEADER,
  type WebhookDeliveryItem,
  type WebhookEndpointItem,
  type WebhookEvent,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Skeleton,
  Switch,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, RotateCcw, Send, Webhook } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ConfirmDialog } from '../layout/confirm-dialog';
import { fieldIssues } from '../lib/server-errors';
import { ApiKeysSection } from './api-keys-section';

const KEY = ['admin', 'webhooks'];

/**
 * FR-BD-03, FR-PLT-09: send events to a CRM (Enterbase or any other) or a partner system.
 * Each endpoint signs its deliveries; failures are retried and logged here.
 */
export function WebhooksPage() {
  const api = useApiClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api.admin.webhooks.list() });
  const [editing, setEditing] = useState<WebhookEndpointItem | 'new' | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Integrations"
          description="Send leads, hiring and billing events to your CRM or other systems as they happen."
        />
        <Button
          onClick={() => setEditing('new')}
          disabled={(list.data?.length ?? 0) >= WEBHOOK_LIMITS.endpoints}
        >
          <Plus aria-hidden /> Add webhook
        </Button>
      </div>

      {secret ? <SecretNotice secret={secret} onDone={() => setSecret(null)} /> : null}

      {list.isPending ? (
        <Skeleton className="h-40" aria-busy aria-label="Loading webhooks" />
      ) : list.isError ? (
        <Alert tone="error" title="Webhooks could not be loaded">
          {describeError(list.error)}
        </Alert>
      ) : list.data.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border border-dashed bg-card px-6 py-14 text-center">
          <Webhook className="size-6 text-muted-foreground" aria-hidden />
          <p className="font-semibold">No webhooks yet</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Add your CRM&apos;s webhook address and pick the events it should get, for example new
            leads from the &ldquo;Hire with us&rdquo; form.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4">
          {list.data.map((e) => (
            <li key={e.id}>
              <EndpointCard endpoint={e} onEdit={() => setEditing(e)} onSecret={setSecret} />
            </li>
          ))}
        </ul>
      )}

      <HowToVerify />

      <ApiKeysSection />

      <EndpointDialog
        endpoint={editing}
        onClose={() => setEditing(null)}
        onSecret={(s) => {
          setSecret(s);
          setEditing(null);
        }}
      />
    </div>
  );
}

function SecretNotice({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <Alert tone="success" title="Copy the signing secret now">
      <div className="grid gap-2">
        <p>It is shown once. Store it in the receiving system to check each delivery.</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded bg-card px-2 py-1 text-sm break-all" aria-label="Signing secret">
            {secret}
          </code>
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void navigator.clipboard
                .writeText(secret)
                .then(() => toast.success('Secret copied'))
                .catch(() => toast.error('Copy it by hand'))
            }
          >
            <Copy aria-hidden /> Copy
          </Button>
          <Button size="sm" variant="ghost" onClick={onDone}>
            I have stored it
          </Button>
        </div>
      </div>
    </Alert>
  );
}

function EndpointCard({
  endpoint: e,
  onEdit,
  onSecret,
}: {
  endpoint: WebhookEndpointItem;
  onEdit: () => void;
  onSecret: (secret: string) => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [showLog, setShowLog] = useState(false);
  const [confirm, setConfirm] = useState<'rotate' | 'delete' | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (err) {
      toast.error(describeError(err));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const health = !e.active ? (
    <Badge tone="neutral">Off</Badge>
  ) : e.failureCount > 0 ? (
    <Badge tone="danger">Failing ({e.failureCount})</Badge>
  ) : e.lastSuccessAt ? (
    <Badge tone="success">Working</Badge>
  ) : (
    <Badge tone="accent">No deliveries yet</Badge>
  );

  return (
    <Card>
      <CardContent className="grid gap-3 pt-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <h2 className="text-[17px] font-semibold">{e.name}</h2>
            <p className="truncate font-mono text-sm text-muted-foreground">{e.url}</p>
          </div>
          {health}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {e.events.map((ev) => (
            <span key={ev} className="rounded bg-subtle px-1.5 py-0.5 font-mono text-xs">
              {ev}
            </span>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">
          Secret ending {e.secretHint}
          {e.lastSuccessAt ? ` · last delivered ${relativeTime(e.lastSuccessAt)}` : ''}
          {e.lastFailureAt ? ` · last failure ${relativeTime(e.lastFailureAt)}` : ''}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            Edit
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy || !e.active}
            onClick={() =>
              void run(async () => {
                await api.admin.webhooks.test(e.id);
                setShowLog(true);
                setTimeout(
                  () => void queryClient.invalidateQueries({ queryKey: [...KEY, e.id] }),
                  2_000,
                );
              }, 'Test delivery queued')
            }
          >
            <Send aria-hidden /> Send test
          </Button>
          <Button size="sm" variant="outline" onClick={() => setShowLog((v) => !v)}>
            {showLog ? 'Hide deliveries' : 'Deliveries'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirm('rotate')}>
            New secret
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive"
            onClick={() => setConfirm('delete')}
          >
            Delete
          </Button>
        </div>
        {showLog ? <DeliveryLog endpointId={e.id} /> : null}
      </CardContent>
      <ConfirmDialog
        open={confirm === 'rotate'}
        onOpenChange={(o) => setConfirm(o ? 'rotate' : null)}
        title="Make a new signing secret?"
        description="The current secret stops working at once. Update the receiving system with the new one."
        confirmLabel="Make new secret"
        loading={busy}
        onConfirm={() =>
          void run(
            async () => onSecret((await api.admin.webhooks.rotate(e.id)).secret),
            'New secret made',
          )
        }
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        onOpenChange={(o) => setConfirm(o ? 'delete' : null)}
        title={`Delete ${e.name}?`}
        description="No more events will be sent to it. Deliveries waiting for a retry are dropped."
        confirmLabel="Delete webhook"
        destructive
        loading={busy}
        onConfirm={() => void run(() => api.admin.webhooks.remove(e.id), 'Webhook deleted')}
      />
    </Card>
  );
}

const DELIVERY_TONE: Record<WebhookDeliveryItem['status'], 'success' | 'danger' | 'accent'> = {
  succeeded: 'success',
  failed: 'danger',
  pending: 'accent',
};

function DeliveryLog({ endpointId }: { endpointId: string }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const log = useQuery({
    queryKey: [...KEY, endpointId],
    queryFn: () => api.admin.webhooks.deliveries(endpointId),
    refetchInterval: (q) => (q.state.data?.some((d) => d.status === 'pending') ? 5_000 : false),
  });

  async function retry(id: string) {
    try {
      await api.admin.webhooks.retry(id);
      toast.success('Will be sent again shortly');
      await queryClient.invalidateQueries({ queryKey: [...KEY, endpointId] });
    } catch (err) {
      toast.error(describeError(err));
    }
  }

  if (log.isPending) return <Skeleton className="h-24" aria-busy aria-label="Loading deliveries" />;
  if (log.isError) return <Alert tone="error">{describeError(log.error)}</Alert>;
  if (log.data.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing sent yet.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">Recent deliveries</caption>
        <thead className="bg-subtle text-left text-muted-foreground">
          <tr>
            <th scope="col" className="p-2 font-medium">
              Event
            </th>
            <th scope="col" className="p-2 font-medium">
              Result
            </th>
            <th scope="col" className="p-2 font-medium">
              Tries
            </th>
            <th scope="col" className="p-2 font-medium">
              When
            </th>
            <th scope="col" className="p-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {log.data.map((d) => (
            <tr key={d.id} className="border-t align-top">
              <td className="p-2 font-mono text-xs">{d.eventType}</td>
              <td className="grid gap-0.5 p-2">
                <span>
                  <Badge tone={DELIVERY_TONE[d.status]}>
                    {d.status === 'succeeded'
                      ? `Delivered${d.responseStatus ? ` (${d.responseStatus})` : ''}`
                      : d.status === 'failed'
                        ? 'Failed'
                        : 'Retrying'}
                  </Badge>
                </span>
                {d.error ? (
                  <span className="text-xs break-words text-muted-foreground">{d.error}</span>
                ) : null}
              </td>
              <td className="p-2 tabular-nums">{d.attempts}</td>
              <td className="p-2 whitespace-nowrap text-muted-foreground">
                {relativeTime(d.createdAt)}
              </td>
              <td className="p-2 text-right">
                {d.status === 'failed' ? (
                  <Button size="sm" variant="outline" onClick={() => void retry(d.id)}>
                    <RotateCcw aria-hidden /> Send again
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function EndpointDialog({
  endpoint,
  onClose,
  onSecret,
}: {
  endpoint: WebhookEndpointItem | 'new' | null;
  onClose: () => void;
  onSecret: (secret: string) => void;
}) {
  const open = endpoint !== null;
  return (
    <Dialog open={open} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader
          title={endpoint === 'new' ? 'Add a webhook' : 'Edit webhook'}
          description="We POST JSON to this address for each event you pick."
        />
        {open ? (
          <EndpointForm
            key={endpoint === 'new' ? 'new' : endpoint.id}
            endpoint={endpoint === 'new' ? null : endpoint}
            onClose={onClose}
            onSecret={onSecret}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function EndpointForm({
  endpoint,
  onClose,
  onSecret,
}: {
  endpoint: WebhookEndpointItem | null;
  onClose: () => void;
  onSecret: (secret: string) => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [name, setName] = useState(endpoint?.name ?? '');
  const [url, setUrl] = useState(endpoint?.url ?? '');
  const [events, setEvents] = useState<WebhookEvent[]>(endpoint?.events ?? ['lead.created']);
  const [active, setActive] = useState(endpoint?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const toggle = (ev: WebhookEvent, on: boolean) =>
    setEvents((prev) => (on ? [...prev, ev] : prev.filter((x) => x !== ev)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (name.trim().length < 2) local.name = 'Give it a name';
    if (!/^https?:\/\/\S+$/i.test(url.trim())) local.url = 'Enter a full address, https://…';
    if (events.length === 0) local.events = 'Pick at least one event';
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    setBusy(true);
    try {
      const body = { name: name.trim(), url: url.trim(), events, active };
      if (endpoint) {
        await api.admin.webhooks.update(endpoint.id, { ...body, version: endpoint.version });
        toast.success('Webhook saved');
        onClose();
      } else {
        const created = await api.admin.webhooks.create(body);
        toast.success('Webhook added');
        onSecret(created.secret);
      }
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (err) {
      const issues = fieldIssues(err);
      if (issues.length > 0) {
        setErrors(
          Object.fromEntries(issues.map((i) => [i.path.split('.')[0] ?? i.path, i.message])),
        );
      } else {
        toast.error(describeError(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex min-h-0 flex-col">
      <DialogBody className="grid gap-4">
        <Field>
          <FieldLabel htmlFor="webhook-name">Name</FieldLabel>
          <Input
            id="webhook-name"
            value={name}
            maxLength={80}
            placeholder="e.g. Enterbase CRM"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={Boolean(errors.name)}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
        <Field>
          <FieldLabel htmlFor="webhook-url">Address (URL)</FieldLabel>
          <Input
            id="webhook-url"
            type="url"
            value={url}
            maxLength={500}
            placeholder="https://crm.example.com/hooks/recruit"
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={Boolean(errors.url)}
          />
          <FieldError>{errors.url}</FieldError>
        </Field>
        <fieldset className="grid gap-3">
          <legend className="mb-1 text-sm font-semibold">Events</legend>
          {WEBHOOK_EVENT_GROUPS.map((g) => (
            <div key={g.label} className="grid gap-1.5">
              <p className="text-xs font-semibold text-muted-foreground uppercase">{g.label}</p>
              {g.events.map((ev) => (
                <label key={ev} className="flex cursor-pointer items-start gap-2 text-sm">
                  <Checkbox
                    checked={events.includes(ev)}
                    onCheckedChange={(v) => toggle(ev, v === true)}
                    aria-label={ev}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-mono text-xs">{ev}</span>
                    <span className="block text-muted-foreground">{WEBHOOK_EVENT_LABEL[ev]}</span>
                  </span>
                </label>
              ))}
            </div>
          ))}
          <FieldError>{errors.events}</FieldError>
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={active} onCheckedChange={setActive} aria-label="Sending on" />
          Sending on
        </label>
      </DialogBody>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {endpoint ? 'Save' : 'Add webhook'}
        </Button>
      </DialogFooter>
    </form>
  );
}

function HowToVerify() {
  return (
    <Card>
      <CardContent className="grid gap-2 pt-5 text-sm">
        <h2 className="font-semibold">Checking deliveries on the receiving side</h2>
        <p className="text-muted-foreground">
          Each request carries <code>{WEBHOOK_SIGNATURE_HEADER}: t=…,v1=…</code>. Compute an
          HMAC-SHA256 of <code>&lt;t&gt;.&lt;raw body&gt;</code> with the signing secret and compare
          it with <code>v1</code>; reject requests whose <code>t</code> is more than five minutes
          old. The <code>id</code> in the body stays the same on retries, so you can ignore repeats.
          Failed deliveries are tried {WEBHOOK_LIMITS.maxAttempts} times over about 15 hours.
        </p>
      </CardContent>
    </Card>
  );
}
