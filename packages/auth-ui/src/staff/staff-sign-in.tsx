'use client';

import { ME_QUERY_KEY } from '@recruit/auth-client/react';
import type { AuthResult, PasswordPortal } from '@recruit/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CredentialsStep } from './credentials-step';
import { MfaChallengeStep } from './mfa-challenge-step';
import { MfaSetupStep } from './mfa-setup-step';

type Step =
  | { kind: 'credentials' }
  | { kind: 'mfa'; challengeToken: string }
  | { kind: 'setup'; setupToken: string };

/** Hook for any flow that ends in an AuthResult: routes to the next step or finishes. */
export function useAuthSteps(onSignedIn: () => void) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ kind: 'credentials' });

  function handle(result: AuthResult) {
    if (result.status === 'authenticated') {
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      onSignedIn();
    } else if (result.status === 'mfa_required') {
      setStep({ kind: 'mfa', challengeToken: result.challengeToken });
    } else {
      setStep({ kind: 'setup', setupToken: result.setupToken });
    }
  }

  return { step, setStep, handle };
}

/**
 * Sign-in for the internal and client portals: email + password, then the authenticator code
 * (or enrolment on first sign-in). The URL stays the same across steps; step tokens live only
 * in memory.
 */
export function StaffSignIn({
  portal,
  title,
  description,
  forgotHref,
  onSignedIn,
}: {
  portal: PasswordPortal;
  title: string;
  description: string;
  forgotHref: string;
  onSignedIn: () => void;
}) {
  const { step, setStep, handle } = useAuthSteps(onSignedIn);

  if (step.kind === 'mfa') {
    return (
      <MfaChallengeStep
        key={step.challengeToken}
        challengeToken={step.challengeToken}
        onResult={handle}
        onBack={() => setStep({ kind: 'credentials' })}
      />
    );
  }
  if (step.kind === 'setup') {
    return <MfaSetupStep setupToken={step.setupToken} onResult={handle} />;
  }
  return (
    <CredentialsStep
      portal={portal}
      title={title}
      description={description}
      forgotHref={forgotHref}
      onResult={handle}
    />
  );
}
