'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, initials } from '@recruit/auth-ui';
import {
  ASSIGNMENT_ROLE_LABEL,
  ASSIGNMENT_ROLES,
  type AssignmentRole,
  type InternalJobDetail,
  type PersonRef,
} from '@recruit/contracts';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from '@recruit/ui';
import { UserRoundPlus, X } from 'lucide-react';
import { useState } from 'react';
import { SearchCombobox } from '../components/search-combobox';

interface Row {
  user: PersonRef;
  role: AssignmentRole;
}

const ROLE_HINT: Record<AssignmentRole, string> = {
  recruiter: 'Sources and moves candidates.',
  screener: 'Checks profiles before they reach the client.',
  lead: 'Owns delivery and the SLA.',
};

/** FR-REC-04: choose who works the job, grouped by role. Saving replaces the whole list. */
export function AssignDialog({
  open,
  onOpenChange,
  job,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: InternalJobDetail;
  onSaved: (job: InternalJobDetail) => void;
}) {
  const api = useApiClient();
  const [rows, setRows] = useState<Row[]>(() =>
    job.assignees.map(({ user, role }) => ({ user, role })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.internal.jobs.assign(job.id, {
        version: job.version,
        assignments: rows.map((r) => ({ userId: r.user.id, role: r.role })),
      });
      onSaved(updated);
      onOpenChange(false);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setRows(job.assignees.map(({ user, role }) => ({ user, role })));
        onOpenChange(next);
      }}
    >
      <DialogContent wide>
        <DialogHeader title="Assign the team" description={job.title} />
        <DialogBody className="grid gap-6">
          {ASSIGNMENT_ROLES.map((role) => {
            const people = rows.filter((r) => r.role === role);
            return (
              <section key={role} className="grid gap-2.5" aria-labelledby={`assign-${role}`}>
                <div>
                  <h3 id={`assign-${role}`} className="text-sm font-semibold">
                    {ASSIGNMENT_ROLE_LABEL[role]}s
                  </h3>
                  <p className="text-sm text-muted-foreground">{ROLE_HINT[role]}</p>
                </div>
                {people.length > 0 ? (
                  <ul className="flex flex-wrap gap-2">
                    {people.map(({ user }) => (
                      <li
                        key={user.id}
                        className="inline-flex items-center gap-2 rounded-full border bg-card py-1 pr-1 pl-1"
                      >
                        <span
                          aria-hidden
                          className="flex size-7 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary-soft-foreground"
                        >
                          {initials(user.fullName, user.email)}
                        </span>
                        <span className="text-sm font-medium">{user.fullName ?? user.email}</span>
                        <button
                          type="button"
                          onClick={() => setRows((all) => all.filter((r) => r.user.id !== user.id))}
                          aria-label={`Remove ${user.fullName ?? user.email}`}
                          className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                        >
                          <X className="size-3.5" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <SearchCombobox
                  id={`assign-add-${role}`}
                  queryKey={['jobs', 'assignees', role]}
                  search={async (q) =>
                    (await api.internal.jobs.assignees({ role, q, limit: 10 })).map((o) => ({
                      id: o.user.id,
                      name: o.user.fullName ?? o.user.email ?? 'Unnamed',
                      hint: o.user.email ?? undefined,
                    }))
                  }
                  excludeIds={rows.map((r) => r.user.id)}
                  onSelect={(option) =>
                    setRows((all) => [
                      ...all,
                      {
                        user: { id: option.id, fullName: option.name, email: option.hint ?? null },
                        role,
                      },
                    ])
                  }
                  placeholder={`Add a ${ASSIGNMENT_ROLE_LABEL[role].toLowerCase()}`}
                  ariaLabel={`Add a ${ASSIGNMENT_ROLE_LABEL[role].toLowerCase()}`}
                  emptyText="Nobody else can take this role"
                />
              </section>
            );
          })}
          {rows.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <UserRoundPlus className="size-4" aria-hidden /> Nobody is assigned yet.
            </p>
          ) : null}
          {error ? <Alert tone="error">{error}</Alert> : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            Save team
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
