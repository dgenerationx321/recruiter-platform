'use client';

import { useApiClient, useCan } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import {
  type PermissionCode,
  type RoleListItem,
  RoleRequestSchema,
  type Scope,
  SCOPES,
} from '@recruit/contracts';
import {
  Alert,
  Badge,
  Button,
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
import { Lock, Plus, ShieldCheck } from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmDialog } from '../layout/confirm-dialog';

const KEY = ['admin', 'roles'] as const;
const SCOPE_LABEL: Record<Scope, string> = {
  own: 'Own',
  team: 'Team',
  org: 'Organization',
  all: 'All',
};

/** FR-ADM-04: system roles (read-only) and custom roles with their permissions and scopes. */
export function RolesManager() {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const canManage = useCan('iam.role.manage', 'all');
  const roles = useQuery({ queryKey: KEY, queryFn: () => api.admin.roles() });
  const [editing, setEditing] = useState<RoleListItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<RoleListItem | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeading
          title="Roles and permissions"
          description="System roles come with the platform. Add custom roles for teams that need a different mix."
        />
        {canManage ? (
          <Button onClick={() => setEditing('new')}>
            <Plus aria-hidden /> New role
          </Button>
        ) : null}
      </div>
      {roles.isPending ? (
        <Skeleton className="h-48" />
      ) : roles.isError ? (
        <Alert tone="error" title="Roles could not be loaded">
          {describeError(roles.error)}
        </Alert>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {roles.data
            .filter((r) => r.userType !== 'candidate')
            .map((r) => (
              <li key={r.id} className="grid gap-2 rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-2 font-semibold">
                    {r.isSystem ? (
                      <Lock className="size-4 text-muted-foreground" aria-label="System role" />
                    ) : (
                      <ShieldCheck className="size-4 text-primary" aria-hidden />
                    )}
                    {r.name}
                  </p>
                  <span className="flex gap-1.5">
                    <Badge>{r.userType === 'client' ? 'Client' : 'Our team'}</Badge>
                    {r.isSystem ? null : <Badge tone="brand">Custom</Badge>}
                  </span>
                </div>
                {r.description ? (
                  <p className="text-sm text-muted-foreground">{r.description}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">{r.permissions.length} permissions</p>
                {canManage && !r.isSystem ? (
                  <div className="flex gap-1 border-t pt-2">
                    <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => setDeleting(r)}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
        </ul>
      )}
      <RoleDialog
        key={editing === 'new' ? 'new' : (editing?.id ?? 'none')}
        role={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          void queryClient.invalidateQueries({ queryKey: KEY });
          setEditing(null);
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => (o ? null : setDeleting(null))}
        title={`Delete ${deleting?.name ?? 'this role'}?`}
        description="People must be moved to another role first."
        confirmLabel="Delete role"
        destructive
        loading={busy}
        onConfirm={() => {
          if (!deleting) return;
          setBusy(true);
          api.admin
            .deleteRole(deleting.id)
            .then(() => {
              void queryClient.invalidateQueries({ queryKey: KEY });
              toast.success('Role deleted');
              setDeleting(null);
            })
            .catch((e: unknown) => toast.error(describeError(e)))
            .finally(() => setBusy(false));
        }}
      />
    </div>
  );
}

function RoleDialog({
  role,
  onClose,
  onSaved,
}: {
  role: RoleListItem | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApiClient();
  const id = useId();
  const existing = role && role !== 'new' ? role : null;
  const catalogue = useQuery({
    queryKey: ['admin', 'permissions'],
    queryFn: () => api.admin.permissions(),
    enabled: role !== null,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [userType, setUserType] = useState<'internal' | 'client'>(
    existing?.userType === 'client' ? 'client' : 'internal',
  );
  const [grants, setGrants] = useState<Map<string, Scope>>(
    new Map(existing?.permissions.map((p) => [p.code, p.scope as Scope]) ?? []),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const scopes: readonly Scope[] = userType === 'client' ? ['own', 'org'] : SCOPES;

  async function save() {
    const parsed = RoleRequestSchema.safeParse({
      name,
      description,
      userType,
      grants: [...grants.entries()].map(([code, scope]) => ({
        code: code as PermissionCode,
        scope,
      })),
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await (existing
        ? api.admin.updateRole(existing.id, parsed.data)
        : api.admin.createRole(parsed.data));
      toast.success('Role saved');
      onSaved();
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const groups = new Map<string, { code: string; description: string }[]>();
  for (const p of catalogue.data ?? []) {
    if (p.code === 'candidates.self.manage') continue;
    const mod = p.code.split('.')[0] ?? 'other';
    groups.set(mod, [...(groups.get(mod) ?? []), p]);
  }

  return (
    <Dialog open={role !== null} onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent wide>
        <DialogHeader
          title={existing ? `Edit ${existing.name}` : 'New role'}
          description="Pick what the role may do and how widely: their own records, their team's, the organization's or everything."
        />
        <DialogBody className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
            <Field>
              <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
              <Input
                id={`${id}-name`}
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
              <FieldError>{errors.name}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-type`}>For</FieldLabel>
              <Select
                id={`${id}-type`}
                value={userType}
                disabled={Boolean(existing)}
                onChange={(e) => {
                  setUserType(e.target.value as 'internal' | 'client');
                  setGrants(new Map());
                }}
              >
                <option value="internal">Our team</option>
                <option value="client">Client users</option>
              </Select>
            </Field>
          </div>
          <Field>
            <FieldLabel htmlFor={`${id}-desc`}>Description (optional)</FieldLabel>
            <Input
              id={`${id}-desc`}
              value={description}
              maxLength={500}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <FieldError>{errors.grants}</FieldError>
          {catalogue.isPending ? (
            <Skeleton className="h-40" />
          ) : (
            <div className="grid max-h-[45vh] gap-3 overflow-y-auto pr-1">
              {[...groups.entries()].map(([mod, perms]) => (
                <fieldset key={mod} className="grid gap-1 rounded-xl border p-3">
                  <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {mod}
                  </legend>
                  {perms.map((p) => {
                    const scope = grants.get(p.code);
                    return (
                      <div
                        key={p.code}
                        className="flex flex-wrap items-center justify-between gap-2 py-1"
                      >
                        <label className="flex min-w-0 items-center gap-2 text-sm">
                          <Checkbox
                            checked={scope !== undefined}
                            onCheckedChange={(v) =>
                              setGrants((cur) => {
                                const next = new Map(cur);
                                if (v === true)
                                  next.set(p.code, userType === 'client' ? 'org' : 'own');
                                else next.delete(p.code);
                                return next;
                              })
                            }
                          />
                          <span className="truncate">{p.description}</span>
                        </label>
                        {scope !== undefined ? (
                          <Select
                            aria-label={`Scope for ${p.description}`}
                            value={scope}
                            className="h-8 w-36 text-xs"
                            onChange={(e) =>
                              setGrants((cur) => new Map(cur).set(p.code, e.target.value as Scope))
                            }
                          >
                            {scopes.map((s) => (
                              <option key={s} value={s}>
                                {SCOPE_LABEL[s]}
                              </option>
                            ))}
                          </Select>
                        ) : null}
                      </div>
                    );
                  })}
                </fieldset>
              ))}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
