'use client';

import { ME_QUERY_KEY, useApiClient } from '@recruit/auth-client/react';
import type { OtpChannel, OtpSendResponse } from '@recruit/contracts';
import {
  Alert,
  Button,
  CodeInput,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  Input,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Mail, MessageSquareText, Smartphone } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormHeader } from '../layout/form-header';
import { attemptsLeft, describeError, errorCode } from '../lib/errors';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(channel: OtpChannel, value: string): string | null {
  const trimmed = value.trim();
  if (channel === 'email') {
    if (!trimmed) return 'Enter your email address';
    return EMAIL.test(trimmed) ? null : 'Enter a valid email address';
  }
  const digits = trimmed.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
  if (!digits) return 'Enter your mobile number';
  return /^[6-9]\d{9}$/.test(digits) ? null : 'Enter a 10-digit Indian mobile number';
}

/**
 * FR-CAN-01 sign-in for candidates with a one-time code. Offers only the channels an admin has
 * enabled (SMS is optional); with one channel there is no switcher at all.
 */
export function CandidateSignIn({
  onSignedIn,
  termsHref,
  privacyHref,
}: {
  onSignedIn: () => void;
  termsHref: string;
  privacyHref: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const methods = useQuery({
    queryKey: ['auth', 'methods'],
    queryFn: () => api.candidate.loginMethods(),
    staleTime: 60_000,
  });

  const available: OtpChannel[] = methods.data
    ? [
        ...(methods.data.candidate.smsOtp ? (['sms'] as const) : []),
        ...(methods.data.candidate.emailOtp ? (['email'] as const) : []),
      ]
    : [];

  const [channel, setChannel] = useState<OtpChannel | null>(null);
  const activeChannel = channel && available.includes(channel) ? channel : (available[0] ?? null);
  const [destination, setDestination] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState<(OtpSendResponse & { to: string; channel: OtpChannel }) | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function send() {
    if (!activeChannel) return;
    const problem = validate(activeChannel, destination);
    setFieldError(problem);
    if (problem) {
      document.getElementById('destination')?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const result = await api.candidate.sendCode({
        channel: activeChannel,
        destination: destination.trim(),
      });
      setSent({ ...result, to: destination.trim(), channel: activeChannel });
    } catch (e) {
      if (errorCode(e) === 'LOGIN_METHOD_DISABLED') void methods.refetch();
      setError(describeError(e));
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <CodeStep
        // A new code (resend) remounts the step, resetting input, errors and the countdown.
        key={sent.challengeId}
        sent={sent}
        onBack={() => {
          setSent(null);
          setError(null);
        }}
        onResend={send}
        onSignedIn={() => {
          void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
          onSignedIn();
        }}
      />
    );
  }

  return (
    <>
      <FormHeader
        title="Sign in or create your account"
        description="Apply to jobs, track every application and hear back faster. No password needed."
      />
      {methods.isPending ? (
        <div className="grid gap-4" aria-busy>
          <Skeleton className="h-11" />
          <Skeleton className="h-11" />
          <Skeleton className="h-12" />
        </div>
      ) : methods.isError || !activeChannel ? (
        <Alert tone="error">
          Sign-in is not available right now. Please try again in a little while.
        </Alert>
      ) : (
        <form
          noValidate
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          {error ? <Alert tone="error">{error}</Alert> : null}
          {available.length > 1 ? (
            <Tabs
              value={activeChannel}
              onValueChange={(value) => {
                setChannel(value as OtpChannel);
                setDestination('');
                setFieldError(null);
              }}
            >
              <TabsList aria-label="Sign in with">
                <TabsTrigger value="sms">
                  <Smartphone aria-hidden /> Mobile
                </TabsTrigger>
                <TabsTrigger value="email">
                  <Mail aria-hidden /> Email
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : null}
          <Field>
            <FieldLabel htmlFor="destination">
              {activeChannel === 'sms' ? 'Mobile number' : 'Email address'}
            </FieldLabel>
            {activeChannel === 'sms' ? (
              <div className="flex">
                <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-base text-muted-foreground">
                  +91
                </span>
                <Input
                  id="destination"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  className="rounded-l-none"
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  aria-invalid={fieldError ? true : undefined}
                  aria-describedby={fieldError ? 'destination-error' : 'destination-hint'}
                />
              </div>
            ) : (
              <Input
                id="destination"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? 'destination-error' : 'destination-hint'}
              />
            )}
            {fieldError ? (
              <FieldError id="destination-error">{fieldError}</FieldError>
            ) : (
              <FieldDescription id="destination-hint">
                {activeChannel === 'sms'
                  ? 'We will text you a 6-digit code.'
                  : 'We will email you a 6-digit code.'}
              </FieldDescription>
            )}
          </Field>
          <Button type="submit" size="lg" loading={pending} className="w-full">
            Send code
          </Button>
          <p className="text-xs leading-relaxed text-muted-foreground">
            By continuing you agree to the{' '}
            <a
              href={termsHref}
              className="font-semibold text-foreground underline-offset-2 hover:underline"
            >
              Terms of Use
            </a>{' '}
            and confirm you have read the{' '}
            <a
              href={privacyHref}
              className="font-semibold text-foreground underline-offset-2 hover:underline"
            >
              Privacy Notice
            </a>
            , which explains how we use your details for recruitment.
          </p>
        </form>
      )}
    </>
  );
}

function CodeStep({
  sent,
  onBack,
  onResend,
  onSignedIn,
}: {
  sent: OtpSendResponse & { to: string; channel: OtpChannel };
  onBack: () => void;
  onResend: () => Promise<void>;
  onSignedIn: () => void;
}) {
  const api = useApiClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [dead, setDead] = useState(false);
  const [pending, setPending] = useState(false);
  const [wait, setWait] = useState(sent.resendAfterSeconds);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function submit(value: string) {
    if (value.length !== 6 || pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await api.candidate.verifyCode({ challengeId: sent.challengeId, code: value });
      if (result.status === 'authenticated') onSignedIn();
    } catch (e) {
      const code = errorCode(e);
      if (code === 'TOO_MANY_ATTEMPTS' || code === 'CODE_EXPIRED') setDead(true);
      const left = attemptsLeft(e);
      setError(
        left !== undefined && left > 0
          ? `That code is not correct. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.`
          : describeError(e),
      );
      setCode('');
    } finally {
      setPending(false);
    }
  }

  const display =
    sent.channel === 'sms' ? `+91 ${sent.to.replace(/^(\+91|0)/, '').trim()}` : sent.to;

  return (
    <>
      <FormHeader
        icon={<MessageSquareText />}
        title="Enter the code"
        description={
          <>
            We sent a 6-digit code to{' '}
            <strong className="font-semibold text-foreground">{display}</strong>. It is valid for{' '}
            {Math.round(sent.expiresInSeconds / 60)} minutes.
          </>
        }
      />
      <form
        className="grid gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(code);
        }}
      >
        <Field>
          <FieldLabel htmlFor="otp">6-digit code</FieldLabel>
          <CodeInput
            id="otp"
            value={code}
            onChange={setCode}
            onComplete={(value: string) => void submit(value)}
            invalid={Boolean(error)}
            disabled={pending || dead}
            aria-describedby={error ? 'otp-error' : undefined}
            autoFocus
          />
          {error ? (
            <p id="otp-error" role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </Field>
        <Button
          type="submit"
          size="lg"
          loading={pending}
          disabled={dead || code.length !== 6}
          className="w-full"
        >
          Verify and continue
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <Button type="button" variant="ghost" className="px-2" onClick={onBack}>
            <ArrowLeft aria-hidden /> Change {sent.channel === 'sms' ? 'number' : 'email'}
          </Button>
          {wait > 0 ? (
            <span className="text-muted-foreground tabular-nums" aria-live="polite">
              Resend in 0:{String(wait).padStart(2, '0')}
            </span>
          ) : (
            <Button type="button" variant="link" onClick={() => void onResend()}>
              Send a new code
            </Button>
          )}
        </div>
      </form>
    </>
  );
}
