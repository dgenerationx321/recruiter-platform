'use client';

import { CandidateSignIn, safeNext } from '@recruit/auth-ui';
import { useRouter, useSearchParams } from 'next/navigation';

export function SignIn() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'), '/account');
  return (
    <CandidateSignIn
      termsHref="/terms"
      privacyHref="/privacy"
      onSignedIn={() => router.replace(next)}
    />
  );
}
