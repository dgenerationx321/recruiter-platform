'use client';

import { createApiClient } from '@recruit/auth-client';
import { ApiClientProvider } from '@recruit/auth-client/react';
import { Toaster } from '@recruit/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';

/**
 * App-wide client providers: API client (cookies, CSRF, refresh), TanStack Query and toasts.
 * When a session can no longer be refreshed, the user is sent to sign in and brought back after.
 */
export function AppProviders({
  apiUrl,
  signInPath,
  protectedPrefixes = ['/'],
  children,
}: {
  apiUrl: string;
  signInPath: string;
  /** Paths where an expired session sends the user to sign in; elsewhere they browse on signed out. */
  protectedPrefixes?: string[];
  children: ReactNode;
}) {
  const router = useRouter();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
      }),
  );
  const [api] = useState(() =>
    createApiClient({
      baseUrl: apiUrl,
      onSessionExpired: () => {
        const path = window.location.pathname;
        if (path.startsWith(signInPath) || !protectedPrefixes.some((p) => path.startsWith(p))) {
          queryClient.removeQueries({ queryKey: ['auth'] });
          return;
        }
        queryClient.clear();
        const next = encodeURIComponent(path + window.location.search);
        router.replace(`${signInPath}?next=${next}`);
      },
    }),
  );

  return (
    <ApiClientProvider client={api}>
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    </ApiClientProvider>
  );
}

/** Only allow redirects back into this app after sign-in (no open redirects). */
export function safeNext(next: string | null, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\'))
    return fallback;
  return next;
}
