'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useApiClient } from '@recruit/auth-client/react';
import { PasswordSchema, type PasswordPortal } from '@recruit/contracts';
import {
  Alert,
  Button,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  PasswordInput,
} from '@recruit/ui';
import { ArrowLeft, MailCheck, UserRoundPlus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FormHeader } from '../layout/form-header';
import { describeError, errorCode } from '../lib/errors';
import { MfaChallengeStep } from './mfa-challenge-step';
import { MfaSetupStep } from './mfa-setup-step';
import { useAuthSteps } from './staff-sign-in';

function BackToSignIn({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded text-sm font-semibold text-primary hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden /> Back to sign in
    </Link>
  );
}

// ── Forgot password ──

const forgotSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Enter your work email')
    .pipe(z.email('Enter a valid email address')),
});

export function ForgotPasswordForm({
  portal,
  signInHref,
}: {
  portal: PasswordPortal;
  signInHref: string;
}) {
  const api = useApiClient();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof forgotSchema>>({
    resolver: zodResolver(forgotSchema),
    mode: 'onTouched',
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setError(null);
    try {
      await api.auth.forgotPassword({ portal, email: email.toLowerCase() });
      setSentTo(email);
    } catch (e) {
      setError(describeError(e));
    }
  });

  if (sentTo) {
    return (
      <>
        <FormHeader
          icon={<MailCheck />}
          title="Check your email"
          description={
            <>
              If <strong className="font-semibold text-foreground">{sentTo}</strong> has a
              TalentBridge account, we have sent a link to reset the password. The link expires in
              60 minutes.
            </>
          }
        />
        <p className="mb-6 text-sm text-muted-foreground">
          Nothing arrived? Check spam, or wait a minute and try again.
        </p>
        <BackToSignIn href={signInHref} />
      </>
    );
  }

  return (
    <>
      <FormHeader
        title="Reset your password"
        description="Enter the email you sign in with. We will send you a link to choose a new password."
      />
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <Field>
          <FieldLabel htmlFor="email">Work email</FieldLabel>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? 'email-error' : undefined}
            {...form.register('email')}
          />
          <FieldError id="email-error">{errors.email?.message}</FieldError>
        </Field>
        <Button type="submit" size="lg" loading={isSubmitting} className="w-full">
          Send reset link
        </Button>
        <BackToSignIn href={signInHref} />
      </form>
    </>
  );
}

// ── New password (reset and invite) ──

const newPasswordSchema = z
  .object({
    password: PasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    path: ['confirm'],
    message: 'Passwords do not match',
  });

function NewPasswordFields({
  form,
}: {
  form: ReturnType<typeof useForm<z.infer<typeof newPasswordSchema>>>;
}) {
  const { errors } = form.formState;
  return (
    <>
      <Field>
        <FieldLabel htmlFor="password">New password</FieldLabel>
        <PasswordInput
          id="password"
          autoComplete="new-password"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby="password-hint password-error"
          {...form.register('password')}
        />
        <FieldDescription id="password-hint">
          At least 10 characters. A short sentence is easier to remember and harder to guess.
        </FieldDescription>
        <FieldError id="password-error">{errors.password?.message}</FieldError>
      </Field>
      <Field>
        <FieldLabel htmlFor="confirm">Confirm password</FieldLabel>
        <PasswordInput
          id="confirm"
          autoComplete="new-password"
          aria-invalid={errors.confirm ? true : undefined}
          aria-describedby={errors.confirm ? 'confirm-error' : undefined}
          {...form.register('confirm')}
        />
        <FieldError id="confirm-error">{errors.confirm?.message}</FieldError>
      </Field>
    </>
  );
}

export function ResetPasswordForm({
  token,
  signInHref,
}: {
  token: string | null;
  signInHref: string;
}) {
  const api = useApiClient();
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
    mode: 'onTouched',
  });

  if (!token) return <InvalidLink signInHref={signInHref} what="reset" />;

  if (done) {
    return (
      <>
        <FormHeader
          title="Password updated"
          description="You have been signed out on every device. Sign in with your new password."
        />
        <Button asChild size="lg" className="w-full">
          <Link href={signInHref}>Go to sign in</Link>
        </Button>
      </>
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    try {
      await api.auth.resetPassword({ token, password });
      setDone(true);
    } catch (e) {
      setError(errorCode(e) === 'INVALID_TOKEN' ? 'invalid' : describeError(e));
    }
  });

  if (error === 'invalid') return <InvalidLink signInHref={signInHref} what="reset" />;

  return (
    <>
      <FormHeader title="Choose a new password" />
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <NewPasswordFields form={form} />
        <Button type="submit" size="lg" loading={form.formState.isSubmitting} className="w-full">
          Update password
        </Button>
      </form>
    </>
  );
}

function InvalidLink({ signInHref, what }: { signInHref: string; what: 'reset' | 'invite' }) {
  return (
    <>
      <FormHeader
        title="This link no longer works"
        description={
          what === 'reset'
            ? 'Reset links work once and expire after 60 minutes. Request a new one from the sign-in page.'
            : 'Invite links work once and expire after 7 days. Ask your administrator to send a new invite.'
        }
      />
      <BackToSignIn href={signInHref} />
    </>
  );
}

// ── Accept invite ──

export function AcceptInviteForm({
  token,
  signInHref,
  onSignedIn,
}: {
  token: string | null;
  signInHref: string;
  onSignedIn: () => void;
}) {
  const api = useApiClient();
  const { step, handle } = useAuthSteps(onSignedIn);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof newPasswordSchema>>({
    resolver: zodResolver(newPasswordSchema),
    mode: 'onTouched',
  });

  if (!token || error === 'invalid') return <InvalidLink signInHref={signInHref} what="invite" />;
  if (step.kind === 'setup') return <MfaSetupStep setupToken={step.setupToken} onResult={handle} />;
  if (step.kind === 'mfa') {
    return (
      <MfaChallengeStep
        challengeToken={step.challengeToken}
        onResult={handle}
        onBack={() => undefined}
      />
    );
  }

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    try {
      handle(await api.auth.acceptInvite({ token, password }));
    } catch (e) {
      setError(errorCode(e) === 'INVALID_TOKEN' ? 'invalid' : describeError(e));
    }
  });

  return (
    <>
      <FormHeader
        icon={<UserRoundPlus />}
        title="Welcome to TalentBridge"
        description="Choose a password for your account. Next, you will set up two-step verification."
      />
      <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-5">
        {error ? <Alert tone="error">{error}</Alert> : null}
        <NewPasswordFields form={form} />
        <Button type="submit" size="lg" loading={form.formState.isSubmitting} className="w-full">
          Create account
        </Button>
      </form>
    </>
  );
}
