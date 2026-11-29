'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useApiClient } from '@recruit/auth-client/react';
import type { AuthResult, PasswordPortal } from '@recruit/contracts';
import { Alert, Button, Field, FieldError, FieldLabel, Input, PasswordInput } from '@recruit/ui';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormHeader } from '../layout/form-header';
import { describeError } from '../lib/errors';

const schema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your work email')
    .pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Enter your password'),
});
type Values = z.infer<typeof schema>;

export function CredentialsStep({
  portal,
  title,
  description,
  forgotHref,
  onResult,
}: {
  portal: PasswordPortal;
  title: string;
  description: string;
  forgotHref: string;
  onResult: (result: AuthResult) => void;
}) {
  const api = useApiClient();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched' });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      onResult(
        await api.auth.login({
          portal,
          email: values.email.toLowerCase(),
          password: values.password,
        }),
      );
    } catch (e) {
      setError(describeError(e));
      form.resetField('password', { keepError: false });
      form.setFocus('password');
    }
  });

  return (
    <>
      <FormHeader title={title} description={description} />
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5">
        {/* role=alert announces the error; focus goes to the password field for a quick retry. */}
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field>
          <FieldLabel htmlFor="email">Work email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
          <FieldError id="email-error">{errors.email?.message}</FieldError>
        </Field>
        <Field>
          <FieldLabel
            htmlFor="password"
            aside={
              <Link
                href={forgotHref}
                className="rounded text-sm font-semibold text-primary hover:underline"
              >
                Forgot password?
              </Link>
            }
          >
            Password
          </FieldLabel>
          <PasswordInput
            id="password"
            autoComplete="current-password"
            aria-invalid={errors.password ? true : undefined}
            aria-describedby={errors.password ? 'password-error' : undefined}
            {...form.register('password')}
          />
          <FieldError id="password-error">{errors.password?.message}</FieldError>
        </Field>
        <Button type="submit" size="lg" loading={isSubmitting} className="mt-1 w-full">
          Continue
        </Button>
      </form>
    </>
  );
}
