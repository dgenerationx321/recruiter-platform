'use client';

import { safeNext, StaffSignIn } from '@recruit/auth-ui';
import { useRouter, useSearchParams } from 'next/navigation';

export function SignIn() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  return (
    <StaffSignIn
      portal="client"
      title="Sign in to the client portal"
      description="Review shortlisted profiles, give feedback and track every requisition."
      forgotHref="/forgot-password"
      onSignedIn={() => router.replace(next)}
    />
  );
}
