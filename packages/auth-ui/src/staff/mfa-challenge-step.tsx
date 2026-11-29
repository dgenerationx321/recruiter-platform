'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { AuthResult } from '@recruit/contracts';
import { Alert, Button, CodeInput, Field, FieldDescription, FieldLabel } from '@recruit/ui';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { FormHeader } from '../layout/form-header';
import { attemptsLeft, describeError, errorCode } from '../lib/errors';

/** Second step for staff and client users: the 6-digit code from their authenticator app. */
export function MfaChallengeStep({
  challengeToken,
  onResult,
  onBack,
}: {
  challengeToken: string;
  onResult: (result: AuthResult) => void;
  onBack: () => void;
}) {
  const api = useApiClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [expired, setExpired] = useState(false);

  async function submit(value: string) {
    if (value.length !== 6 || pending) return;
    setPending(true);
    setError(null);
    try {
      onResult(await api.auth.verifyMfa({ challengeToken, code: value }));
    } catch (e) {
      if (errorCode(e) === 'INVALID_TOKEN') setExpired(true);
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

  return (
    <>
      <FormHeader
        icon={<ShieldCheck />}
        title="Two-step verification"
        description="Open your authenticator app and enter the 6-digit code for TalentBridge."
      />
      {expired ? (
        <div className="grid gap-4">
          <Alert tone="warning" title="This sign-in step has timed out">
            For your security, please enter your password again.
          </Alert>
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft aria-hidden /> Back to sign in
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(code);
          }}
        >
          <Field>
            <FieldLabel htmlFor="totp">Verification code</FieldLabel>
            <CodeInput
              id="totp"
              value={code}
              onChange={setCode}
              onComplete={(value: string) => void submit(value)}
              invalid={Boolean(error)}
              aria-describedby={error ? 'totp-error' : 'totp-hint'}
              autoFocus
              disabled={pending}
            />
            {error ? (
              <p id="totp-error" role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            ) : (
              <FieldDescription id="totp-hint">The code changes every 30 seconds.</FieldDescription>
            )}
          </Field>
          <Button
            type="submit"
            size="lg"
            loading={pending}
            disabled={code.length !== 6}
            className="w-full"
          >
            Verify and sign in
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={onBack}
            className="justify-self-start px-2"
          >
            <ArrowLeft aria-hidden /> Use a different account
          </Button>
          <p className="text-sm text-muted-foreground">
            Lost access to your authenticator app? Ask your administrator to reset two-step
            verification.
          </p>
        </form>
      )}
    </>
  );
}
