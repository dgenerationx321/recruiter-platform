'use client';

import { useApiClient } from '@recruit/auth-client/react';
import type { AuthResult, MfaSetupResponse } from '@recruit/contracts';
import { Alert, Button, CodeInput, Field, FieldLabel, Skeleton } from '@recruit/ui';
import { Check, Copy, KeyRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import QRCode from 'react-qr-code';
import { FormHeader } from '../layout/form-header';
import { describeError } from '../lib/errors';

function groupKey(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

/**
 * Enrolment in two-step verification: scan a QR code (or type the key) into an authenticator
 * app, then prove it with one code. Shown on first sign-in and after an admin reset.
 */
export function MfaSetupStep({
  setupToken,
  onResult,
}: {
  setupToken: string;
  onResult: (result: AuthResult) => void;
}) {
  const api = useApiClient();
  const [setup, setSetup] = useState<MfaSetupResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showKey, setShowKey] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api.auth
      .startMfaSetup({ setupToken })
      .then((result) => !cancelled && setSetup(result))
      .catch((e: unknown) => !cancelled && setLoadError(describeError(e)));
    return () => {
      cancelled = true;
    };
  }, [api, setupToken]);

  async function submit(value: string) {
    if (value.length !== 6 || pending) return;
    setPending(true);
    setError(null);
    try {
      onResult(await api.auth.confirmMfaSetup({ setupToken, code: value }));
    } catch (e) {
      setError(describeError(e));
      setCode('');
    } finally {
      setPending(false);
    }
  }

  async function copyKey() {
    if (!setup) return;
    await navigator.clipboard.writeText(setup.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <FormHeader
        icon={<KeyRound />}
        title="Set up two-step verification"
        description="TalentBridge protects candidate and client data with a second step at sign-in. This takes about a minute."
      />
      {loadError ? (
        <Alert tone="error">{loadError}</Alert>
      ) : (
        <ol className="grid gap-6">
          <li className="grid gap-1.5">
            <StepLabel n={1}>Install an authenticator app</StepLabel>
            <p className="pl-9 text-sm text-muted-foreground">
              Google Authenticator, Microsoft Authenticator or any app that supports TOTP.
            </p>
          </li>
          <li className="grid gap-3">
            <StepLabel n={2}>Scan this QR code with the app</StepLabel>
            <div className="ml-9 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="flex size-[148px] shrink-0 items-center justify-center rounded-lg border bg-white p-2.5">
                {setup ? (
                  <QRCode
                    value={setup.otpauthUrl}
                    size={126}
                    fgColor="#1a1c1e"
                    title="QR code for your authenticator app"
                  />
                ) : (
                  <Skeleton className="size-[126px]" />
                )}
              </div>
              <div className="grid gap-2 text-sm">
                <p className="text-muted-foreground">Can&apos;t scan it?</p>
                {showKey && setup ? (
                  <div className="grid gap-2">
                    <code className="rounded-md border bg-subtle px-2.5 py-1.5 font-mono text-[13px] tracking-wide break-all">
                      {groupKey(setup.secret)}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyKey()}
                    >
                      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                      {copied ? 'Copied' : 'Copy key'}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="link"
                    className="justify-self-start"
                    disabled={!setup}
                    onClick={() => setShowKey(true)}
                  >
                    Enter a setup key instead
                  </Button>
                )}
              </div>
            </div>
          </li>
          <li className="grid gap-3">
            <StepLabel n={3}>Enter the 6-digit code from the app</StepLabel>
            <form
              className="ml-9 grid gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit(code);
              }}
            >
              <Field>
                <FieldLabel htmlFor="setup-code" className="sr-only">
                  Code from your authenticator app
                </FieldLabel>
                <CodeInput
                  id="setup-code"
                  value={code}
                  onChange={setCode}
                  onComplete={(value: string) => void submit(value)}
                  invalid={Boolean(error)}
                  aria-describedby={error ? 'setup-error' : undefined}
                  disabled={!setup || pending}
                />
                {error ? (
                  <p id="setup-error" role="alert" className="text-sm font-medium text-destructive">
                    {error}
                  </p>
                ) : null}
              </Field>
              <Button type="submit" size="lg" loading={pending} disabled={code.length !== 6}>
                Turn on and continue
              </Button>
            </form>
          </li>
        </ol>
      )}
    </>
  );
}

function StepLabel({ n, children }: { n: number; children: string }) {
  return (
    <p className="flex items-center gap-3 text-[15px] font-semibold">
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary"
        aria-hidden
      >
        {n}
      </span>
      {children}
    </p>
  );
}
