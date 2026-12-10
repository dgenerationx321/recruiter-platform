'use client';

import { useMe, useSignOut } from '@recruit/auth-client/react';
import { NotificationBell, usePortalUser } from '@recruit/auth-ui';
import { Button, Wordmark } from '@recruit/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

/** Public site header: shows "Sign in" or the account link depending on the session. */
export function SiteHeader() {
  const router = useRouter();
  const me = useMe();
  const signOut = useSignOut(() => router.replace('/'));
  const signedIn = Boolean(usePortalUser(['candidate']));

  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="rounded-md" aria-label="TalentBridge home">
          <Wordmark />
        </Link>
        <nav aria-label="Account" className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/jobs">Jobs</Link>
          </Button>
          {signedIn ? null : (
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href="/hire">For employers</Link>
            </Button>
          )}
          {me.isPending ? null : signedIn ? (
            <>
              <NotificationBell />
              <Button asChild variant="ghost" size="sm">
                <Link href="/account">My account</Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                loading={signOut.isPending}
                onClick={() => signOut.mutate()}
              >
                Sign out
              </Button>
            </>
          ) : (
            <Button asChild size="sm">
              <Link href="/login">Sign in</Link>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
}
