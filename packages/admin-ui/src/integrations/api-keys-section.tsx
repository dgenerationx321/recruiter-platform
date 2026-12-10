'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, relativeTime } from '@recruit/auth-ui';
import {
  API_KEY_LIMITS,
  API_KEY_SCOPE_LABEL,
  API_KEY_SCOPES,
  type ApiKeyItem,
  type ApiKeyScope,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
  Select,
  Skeleton,
  toast,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ConfirmDialog } from '../layout/confirm-dialog';

const KEY = ['admin', 'api-keys'];

const EXPIRY_OPTIONS: { label: string; days: number | null }[] = [
  { label: '90 days', days: 90 },
  { label: '1 year', days: 365 },
  { label: '2 years', days: 730 },
  { label: 'Never', days: null },
];

function keyStatus(k: ApiKeyItem): { label: string; tone: 'success' | 'neutral' | 'danger' } {
  if (k.revokedAt) return { label: 'Revoked', tone: 'neutral' };
  if (k.expiresAt && new Date(k.expiresAt) <= new Date())
    return { label: 'Expired', tone: 'danger' };
  return { label: 'Active', tone: 'success' };
}

/**
 * FR-PLT-09: keys for the partner API (/partner/v1), e.g. a CRM pushing and reading leads or a
 * job board reading published jobs. The full key is shown once.
 */
export function ApiKeysSection() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: KEY, queryFn: () => api.admin.apiKeys.list() });
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKeyItem | null>(null);
  const [busy, setBusy] = useState(false);

  async function revoke(k: ApiKeyItem) {
    setBusy(true);
    try {
      await api.admin.apiKeys.revoke(k.id);
      toast.success('Key revoked');
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
      setRevoking(null);
    }
  }

  const active = list.data?.filter((k) => keyStatus(k).label === 'Active').length ?? 0;
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>API keys</CardTitle>
          <CardDescription>
            For systems that call us: a CRM adding or reading leads, a job board reading jobs.
            Requests go to <code>/partner/v1</code> with <code>Authorization: Bearer rk_…</code>.
          </CardDescription>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => setAdding(true)}
          disabled={active >= API_KEY_LIMITS.keys}
        >
          <Plus aria-hidden /> New key
        </Button>
      </CardHeader>
      <CardContent className="grid gap-3">
        {secret ? (
          <Alert tone="success" title="Copy the key now">
            <div className="grid gap-2">
              <p>It is shown once. Anyone with it can call the API with its permissions.</p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded bg-card px-2 py-1 text-sm break-all" aria-label="API key">
                  {secret}
                </code>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(secret)
                      .then(() => toast.success('Key copied'))
                      .catch(() => toast.error('Copy it by hand'))
                  }
                >
                  <Copy aria-hidden /> Copy
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSecret(null)}>
                  Done
                </Button>
              </div>
            </div>
          </Alert>
        ) : null}
        {list.isPending ? (
          <Skeleton className="h-20" aria-busy aria-label="Loading API keys" />
        ) : list.isError ? (
          <Alert tone="error">{describeError(list.error)}</Alert>
        ) : list.data.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <KeyRound className="size-4" aria-hidden /> No keys yet.
          </p>
        ) : (
          <ul className="grid divide-y">
            {list.data.map((k) => {
              const status = keyStatus(k);
              return (
                <li key={k.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                  <div className="mr-auto grid min-w-0 gap-0.5">
                    <span className="font-medium">{k.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">
                      rk_{k.prefix}_… · {k.scopes.join(', ')}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {k.lastUsedAt ? `Used ${relativeTime(k.lastUsedAt)}` : 'Never used'}
                      {k.expiresAt && !k.revokedAt
                        ? ` · expires ${new Date(k.expiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}`
                        : ''}
                    </span>
                  </div>
                  <Badge tone={status.tone}>{status.label}</Badge>
                  {status.label === 'Active' ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setRevoking(k)}
                      aria-label={`Revoke ${k.name}`}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
      <NewKeyDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={(s) => {
          setSecret(s);
          setAdding(false);
        }}
      />
      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(o) => (o ? null : setRevoking(null))}
        title={`Revoke ${revoking?.name ?? 'this key'}?`}
        description="Calls with this key stop working at once. This cannot be undone."
        confirmLabel="Revoke key"
        destructive
        loading={busy}
        onConfirm={() => (revoking ? void revoke(revoking) : undefined)}
      />
    </Card>
  );
}

function NewKeyDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (secret: string) => void;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<ApiKeyScope[]>([]);
  const [expiry, setExpiry] = useState('365');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (name.trim().length < 2) local.name = 'Name the system that will use it';
    if (scopes.length === 0) local.scopes = 'Pick at least one permission';
    setErrors(local);
    if (Object.keys(local).length > 0) return;
    setBusy(true);
    try {
      const created = await api.admin.apiKeys.create({
        name: name.trim(),
        scopes,
        expiresInDays: expiry === 'never' ? null : Number(expiry),
      });
      await queryClient.invalidateQueries({ queryKey: KEY });
      setName('');
      setScopes([]);
      onCreated(created.secret);
    } catch (err) {
      toast.error(describeError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader title="New API key" description="Give it only the permissions it needs." />
        <form onSubmit={(e) => void submit(e)} noValidate className="flex min-h-0 flex-col">
          <DialogBody className="grid gap-4">
            <Field>
              <FieldLabel htmlFor="api-key-name">Used by</FieldLabel>
              <Input
                id="api-key-name"
                value={name}
                maxLength={80}
                placeholder="e.g. Enterbase CRM"
                onChange={(e) => setName(e.target.value)}
                aria-invalid={Boolean(errors.name)}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-semibold">Permissions</legend>
              {API_KEY_SCOPES.map((s) => (
                <label key={s} className="flex cursor-pointer items-start gap-2 text-sm">
                  <Checkbox
                    checked={scopes.includes(s)}
                    onCheckedChange={(v) =>
                      setScopes((prev) => (v === true ? [...prev, s] : prev.filter((x) => x !== s)))
                    }
                    aria-label={s}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-mono text-xs">{s}</span>
                    <span className="block text-muted-foreground">{API_KEY_SCOPE_LABEL[s]}</span>
                  </span>
                </label>
              ))}
              <FieldError>{errors.scopes}</FieldError>
            </fieldset>
            <Field>
              <FieldLabel htmlFor="api-key-expiry">Expires after</FieldLabel>
              <Select
                id="api-key-expiry"
                value={expiry}
                onChange={(e) => setExpiry(e.target.value)}
              >
                {EXPIRY_OPTIONS.map((o) => (
                  <option key={o.label} value={o.days === null ? 'never' : String(o.days)}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Create key
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
