'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import type { UsersApi } from '@recruit/auth-client';
import { describeError } from '@recruit/auth-ui';
import {
  Alert,
  Button,
  ChoiceRow,
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  Field,
  FieldError,
  FieldLabel,
  Input,
  toast,
} from '@recruit/ui';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

export interface RoleOption {
  key: string;
  name: string;
  description: string;
}

const schema = z.object({
  fullName: z.string().trim().min(1, 'Enter their name').max(150),
  email: z
    .string()
    .trim()
    .min(1, 'Enter their work email')
    .pipe(z.email('Enter a valid email address')),
  roleKeys: z.array(z.string()).min(1, 'Choose at least one role'),
});
type Values = z.infer<typeof schema>;

export function InviteUserDialog({
  open,
  onOpenChange,
  api,
  roleOptions,
  noun,
  onInvited,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: UsersApi;
  roleOptions: RoleOption[];
  noun: string;
  onInvited: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', roleKeys: [] },
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;

  const close = (next: boolean) => {
    if (!next) {
      form.reset();
      setError(null);
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.invite({ ...values, email: values.email.toLowerCase() });
      toast.success(`Invite sent to ${values.email}`);
      onInvited();
      close(false);
    } catch (e) {
      setError(describeError(e));
    }
  });

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <form
          noValidate
          onSubmit={(event) => void onSubmit(event)}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader
            title={`Invite ${noun}`}
            description="They get an email with a link to set a password and turn on two-step verification. The link works for 7 days."
          />
          <DialogBody className="grid gap-5">
            {error ? <Alert tone="error">{error}</Alert> : null}
            <Field>
              <FieldLabel htmlFor="invite-name">Full name</FieldLabel>
              <Input
                id="invite-name"
                autoComplete="off"
                aria-invalid={errors.fullName ? true : undefined}
                aria-describedby={errors.fullName ? 'invite-name-error' : undefined}
                {...form.register('fullName')}
              />
              <FieldError id="invite-name-error">{errors.fullName?.message}</FieldError>
            </Field>
            <Field>
              <FieldLabel htmlFor="invite-email">Work email</FieldLabel>
              <Input
                id="invite-email"
                type="email"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={errors.email ? true : undefined}
                aria-describedby={errors.email ? 'invite-email-error' : undefined}
                {...form.register('email')}
              />
              <FieldError id="invite-email-error">{errors.email?.message}</FieldError>
            </Field>
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-sm font-semibold">Roles</legend>
              <Controller
                control={form.control}
                name="roleKeys"
                render={({ field }) => (
                  <>
                    {roleOptions.map((role) => (
                      <ChoiceRow
                        key={role.key}
                        id={`invite-role-${role.key}`}
                        label={role.name}
                        description={role.description}
                        checked={field.value.includes(role.key)}
                        onCheckedChange={(checked) =>
                          field.onChange(
                            checked
                              ? [...field.value, role.key]
                              : field.value.filter((key) => key !== role.key),
                          )
                        }
                      />
                    ))}
                  </>
                )}
              />
              <FieldError>{errors.roleKeys?.message}</FieldError>
            </fieldset>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Send invite
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
