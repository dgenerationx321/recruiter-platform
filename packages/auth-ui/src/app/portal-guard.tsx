'use client';

import { useMe, useSignOut } from '@recruit/auth-client/react';
import type { UserType } from '@recruit/contracts';
import { Button, Card, Skeleton } from '@recruit/ui';
import { ArrowLeftRight } from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';

const PORTAL_NAME: Record<UserType, string> = {
  internal: 'the recruitment workspace',
  client: 'the client portal',
  candidate: 'the candidate site',
};

/**
 * The session cookie is shared by all portals (one parent domain), so a browser signed in to
 * one portal is also "signed in" on the others. Each portal renders only for its own kind of
 * user and otherwise offers to sign out. The API enforces access regardless.
 */
export function PortalGuard({
  allow,
  signInHref,
  children,
}: {
  allow: UserType[];
  signInHref: string;
  children: ReactNode;
}) {
  const me = useMe();
  const router = useRouter();
  const signOut = useSignOut(() => router.replace(signInHref));

  if (me.isPending || me.isError) {
    return (
      <div className="grid gap-4" aria-busy>
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-32" />
      </div>
    );
  }

  const userType = me.data.user.userType;
  if (allow.includes(userType)) return <>{children}</>;

  return (
    <Card className="mx-auto mt-6 grid max-w-lg gap-4 p-6 sm:p-8">
      <span className="flex size-11 items-center justify-center rounded-lg bg-accent-soft text-accent-foreground">
        <ArrowLeftRight className="size-5" aria-hidden />
      </span>
      <div className="grid gap-1.5">
        <h1 className="text-xl font-semibold tracking-tight">
          This page is for a different account
        </h1>
        <p className="text-[15px] text-muted-foreground">
          You are signed in as {me.data.user.fullName ?? me.data.user.email ?? me.data.user.phone}{' '}
          on {PORTAL_NAME[userType]}. Sign out to continue here with another account.
        </p>
      </div>
      <Button
        loading={signOut.isPending}
        onClick={() => signOut.mutate()}
        className="justify-self-start"
      >
        Sign out and continue
      </Button>
    </Card>
  );
}

/** The signed-in user only if they belong to this portal; undefined otherwise. */
export function usePortalUser(allow: UserType[]) {
  const me = useMe();
  return me.data && allow.includes(me.data.user.userType) ? me.data : undefined;
}
