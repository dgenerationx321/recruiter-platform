'use client';

import type { MeResponse, PermissionCode, Scope } from '@recruit/contracts';
import { scopeRank } from '@recruit/contracts';
import { type UseQueryResult, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext } from 'react';
import type { ApiClient } from '../client';

const ApiClientContext = createContext<ApiClient | null>(null);

export const ME_QUERY_KEY = ['auth', 'me'] as const;

export function ApiClientProvider({
  client,
  children,
}: {
  client: ApiClient;
  children: ReactNode;
}) {
  return <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>;
}

export function useApiClient(): ApiClient {
  const client = useContext(ApiClientContext);
  if (!client) throw new Error('useApiClient must be used inside <ApiClientProvider>');
  return client;
}

/** The signed-in user, roles and permissions. `data` is undefined while loading or signed out. */
export function useMe(options: { enabled?: boolean } = {}): UseQueryResult<MeResponse> {
  const api = useApiClient();
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: () => api.auth.me(),
    retry: false,
    staleTime: 60_000,
    enabled: options.enabled ?? true,
  });
}

/**
 * Cosmetic permission check for showing or hiding UI. The API enforces permissions on every
 * request (CLAUDE.md), so never rely on this for security.
 */
export function useCan(code: PermissionCode, minScope?: Scope): boolean {
  const { data } = useMe();
  const held = data?.permissions[code];
  if (!held) return false;
  return minScope ? scopeRank(held) >= scopeRank(minScope) : true;
}

/** Signs out, forgets every cached query and runs `onDone` (usually a redirect). */
export function useSignOut(onDone?: () => void) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.auth.logout(),
    onSettled: () => {
      queryClient.clear();
      onDone?.();
    },
  });
}
