'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useApiClient } from '@recruit/auth-client/react';
import { describeError, initials } from '@recruit/auth-ui';
import type { TeamListItem, UserListItem } from '@recruit/contracts';
import {
  Alert,
  Button,
  Card,
  ChoiceRow,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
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
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal, PencilLine, Plus, Trash2, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';
import { ConfirmDialog } from '../layout/confirm-dialog';

const TEAMS_KEY = ['admin', 'teams'] as const;

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a team name').max(100),
  description: z.string().trim().max(500),
  leadUserId: z.string().min(1, 'Choose a team lead'),
  memberIds: z.array(z.string()),
});
type Values = z.infer<typeof schema>;

function Avatar({ name, email }: { name: string | null; email: string | null }) {
  return (
    <span
      title={name ?? email ?? undefined}
      className="flex size-8 items-center justify-center rounded-full border-2 border-card bg-primary-soft text-[11px] font-bold text-primary"
    >
      {initials(name, email)}
    </span>
  );
}

/** Recruiter teams: a lead and members. Leads see their own teams; admins manage all. */
export function TeamsManager({ canManage }: { canManage: boolean }) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const teams = useQuery({ queryKey: TEAMS_KEY, queryFn: () => api.admin.teams.list() });
  const [editing, setEditing] = useState<TeamListItem | 'new' | null>(null);
  const [deleting, setDeleting] = useState<TeamListItem | null>(null);

  const remove = useMutation({
    mutationFn: (team: TeamListItem) => api.admin.teams.remove(team.id),
    onSuccess: (_, team) => {
      toast.success(`${team.name} was deleted`);
      setDeleting(null);
      void queryClient.invalidateQueries({ queryKey: TEAMS_KEY });
    },
    onError: (e) => toast.error(describeError(e)),
  });

  if (teams.isPending) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-44" />
        ))}
      </div>
    );
  }
  if (teams.isError) return <Alert tone="error">{describeError(teams.error)}</Alert>;

  return (
    <div className="grid grid-cols-1 gap-4">
      {teams.data.length > 0 ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {teams.data.length} {teams.data.length === 1 ? 'team' : 'teams'}
          </p>
          {canManage ? (
            <Button onClick={() => setEditing('new')}>
              <Plus aria-hidden /> New team
            </Button>
          ) : null}
        </div>
      ) : null}

      {teams.data.length === 0 ? (
        <EmptyState
          icon={<UsersRound />}
          title="No teams yet"
          description="Group recruiters and screeners under a team lead. Leads can then see and manage their team's work."
          action={
            canManage ? (
              <Button onClick={() => setEditing('new')}>
                <Plus aria-hidden /> New team
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teams.data.map((team) => (
            <li key={team.id}>
              <Card className="flex h-full flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold">{team.name}</h2>
                    {team.description ? (
                      <p className="line-clamp-2 text-sm text-muted-foreground">
                        {team.description}
                      </p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`Actions for ${team.name}`}>
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(team)}>
                          <PencilLine aria-hidden /> Edit team
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => setDeleting(team)}
                          className="text-destructive [&_svg]:text-destructive"
                        >
                          <Trash2 aria-hidden /> Delete team
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </div>
                <div className="mt-auto grid gap-3 border-t pt-4 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">Lead</span>
                    <span className="truncate font-semibold">
                      {team.lead ? (team.lead.fullName ?? team.lead.email) : 'No lead'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-muted-foreground">
                      {team.members.length} {team.members.length === 1 ? 'member' : 'members'}
                    </span>
                    <span className="flex -space-x-2" aria-hidden>
                      {team.members.slice(0, 5).map((m) => (
                        <Avatar key={m.id} name={m.fullName} email={m.email} />
                      ))}
                      {team.members.length > 5 ? (
                        <span className="flex size-8 items-center justify-center rounded-full border-2 border-card bg-muted text-[11px] font-bold text-muted-foreground">
                          +{team.members.length - 5}
                        </span>
                      ) : null}
                    </span>
                  </div>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <TeamDialog
          team={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => void queryClient.invalidateQueries({ queryKey: TEAMS_KEY })}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDeleting(null)}
          title={`Delete ${deleting.name}?`}
          description="Members stay in the system and keep their roles; they are just no longer grouped under this lead."
          confirmLabel="Delete team"
          destructive
          loading={remove.isPending}
          onConfirm={() => remove.mutate(deleting)}
        />
      ) : null}
    </div>
  );
}

function TeamDialog({
  team,
  onClose,
  onSaved,
}: {
  team: TeamListItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const api = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const people = useQuery({
    queryKey: ['admin', 'users', 'team-candidates'],
    queryFn: async () => {
      const [leads, recruiters, screeners] = await Promise.all([
        api.admin.users.list({ roleKey: 'team_lead', status: 'active', limit: 100 }),
        api.admin.users.list({ roleKey: 'recruiter', limit: 100 }),
        api.admin.users.list({ roleKey: 'screener', limit: 100 }),
      ]);
      const members = new Map<string, UserListItem>();
      for (const user of [...recruiters.items, ...screeners.items]) {
        if (user.status !== 'disabled') members.set(user.id, user);
      }
      return { leads: leads.items, members: [...members.values()] };
    },
  });

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: team?.name ?? '',
      description: team?.description ?? '',
      leadUserId: team?.lead?.id ?? '',
      memberIds: team?.members.map((m) => m.id) ?? [],
    },
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      if (team) {
        await api.admin.teams.update(team.id, {
          version: team.version,
          name: values.name,
          description: values.description || null,
          leadUserId: values.leadUserId,
          memberIds: values.memberIds,
        });
        toast.success(`${values.name} was updated`);
      } else {
        await api.admin.teams.create({
          name: values.name,
          ...(values.description ? { description: values.description } : {}),
          leadUserId: values.leadUserId,
          memberIds: values.memberIds,
        });
        toast.success(`${values.name} was created`);
      }
      onSaved();
      onClose();
    } catch (e) {
      setError(describeError(e));
    }
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent wide>
        <form
          noValidate
          onSubmit={(event) => void onSubmit(event)}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader
            title={team ? `Edit ${team.name}` : 'New team'}
            description="A lead and the recruiters and screeners who work with them."
          />
          <DialogBody className="grid gap-5">
            {error ? <Alert tone="error">{error}</Alert> : null}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="team-name">Team name</FieldLabel>
                <Input
                  id="team-name"
                  aria-invalid={errors.name ? true : undefined}
                  aria-describedby={errors.name ? 'team-name-error' : undefined}
                  {...form.register('name')}
                />
                <FieldError id="team-name-error">{errors.name?.message}</FieldError>
              </Field>
              <Field>
                <FieldLabel htmlFor="team-lead">Team lead</FieldLabel>
                <Select
                  id="team-lead"
                  disabled={people.isPending}
                  aria-invalid={errors.leadUserId ? true : undefined}
                  aria-describedby={errors.leadUserId ? 'team-lead-error' : 'team-lead-hint'}
                  {...form.register('leadUserId')}
                >
                  <option value="">Choose…</option>
                  {people.data?.leads.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.fullName ?? user.email}
                    </option>
                  ))}
                </Select>
                {errors.leadUserId ? (
                  <FieldError id="team-lead-error">{errors.leadUserId.message}</FieldError>
                ) : (
                  <FieldDescription id="team-lead-hint">
                    People with the Team lead role.
                  </FieldDescription>
                )}
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="team-description">Description (optional)</FieldLabel>
              <Textarea id="team-description" rows={2} {...form.register('description')} />
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-semibold">Members</legend>
              {people.isPending ? (
                <Skeleton className="h-32" />
              ) : people.data && people.data.members.length > 0 ? (
                <Controller
                  control={form.control}
                  name="memberIds"
                  render={({ field }) => (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {people.data.members.map((user) => (
                        <ChoiceRow
                          key={user.id}
                          id={`member-${user.id}`}
                          label={user.fullName ?? user.email ?? 'Unnamed'}
                          description={user.roles.map((r) => r.name).join(', ')}
                          checked={field.value.includes(user.id)}
                          onCheckedChange={(checked) =>
                            field.onChange(
                              checked
                                ? [...field.value, user.id]
                                : field.value.filter((id) => id !== user.id),
                            )
                          }
                        />
                      ))}
                    </div>
                  )}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No recruiters or screeners yet. Invite them from Users first.
                </p>
              )}
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {team ? 'Save team' : 'Create team'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
