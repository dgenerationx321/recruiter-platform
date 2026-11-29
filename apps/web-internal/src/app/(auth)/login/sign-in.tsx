'use client';

import { safeNext, StaffSignIn } from '@recruit/auth-ui';
import { useRouter, useSearchParams } from 'next/navigation';

export function SignIn() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  return (
    <StaffSignIn
      portal="internal"
      title="Sign in to your workspace"
      description="For TalentBridge recruiters, screeners, leads and admins."
      forgotHref="/forgot-password"
      onSignedIn={() => router.replace(next)}
    />
  );
}
