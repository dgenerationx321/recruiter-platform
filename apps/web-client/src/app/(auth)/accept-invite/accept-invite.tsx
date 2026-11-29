'use client';

import { AcceptInviteForm } from '@recruit/auth-ui';
import { useRouter } from 'next/navigation';

export function AcceptInvite({ token }: { token: string | null }) {
  const router = useRouter();
  return (
    <AcceptInviteForm token={token} signInHref="/login" onSignedIn={() => router.replace('/')} />
  );
}
