'use client';

import type { UsersApi } from '@recruit/auth-client';
import { describeError } from '@recruit/auth-ui';
import type { UserListItem } from '@recruit/contracts';
import {
  Alert,
  Button,
  ChoiceRow,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  toast,
} from '@recruit/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { RoleOption } from './invite-user-dialog';

/** Replace a user's roles. New permissions apply on their very next request. */
export function EditRolesDialog({
  user,
  api,
  roleOptions,
  onClose,
  onSaved,
}: {
  user: UserListItem;
  api: UsersApi;
  roleOptions: RoleOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selected, setSelected] = useState(() => user.roles.map((role) => role.key));
  const save = useMutation({
    mutationFn: () => api.update(user.id, { version: user.version, roleKeys: selected }),
    onSuccess: () => {
      toast.success(`Roles updated for ${user.fullName ?? user.email}`);
      onSaved();
      onClose();
    },
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader
          title={`Roles for ${user.fullName ?? user.email}`}
          description="Permissions change immediately, including in their open sessions."
        />
        <DialogBody className="grid gap-2">
          {save.error ? <Alert tone="error">{describeError(save.error)}</Alert> : null}
          {roleOptions.map((role) => (
            <ChoiceRow
              key={role.key}
              id={`role-${role.key}`}
              label={role.name}
              description={role.description}
              checked={selected.includes(role.key)}
              onCheckedChange={(checked) =>
                setSelected((keys) =>
                  checked ? [...keys, role.key] : keys.filter((k) => k !== role.key),
                )
              }
            />
          ))}
          {selected.length === 0 ? (
            <p className="text-sm font-medium text-destructive" role="alert">
              Choose at least one role.
            </p>
          ) : null}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={save.isPending}
            disabled={selected.length === 0}
            onClick={() => save.mutate()}
          >
            Save roles
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
