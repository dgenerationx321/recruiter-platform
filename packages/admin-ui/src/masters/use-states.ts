import { useApiClient } from '@recruit/auth-client/react';
import { useQuery } from '@tanstack/react-query';

export const MASTERS_KEY = ['admin', 'masters'] as const;

/** All states and UTs (36), for the city filter and the city form. */
export function useStates() {
  const api = useApiClient();
  return useQuery({
    queryKey: [...MASTERS_KEY, 'locations', 'states'],
    queryFn: async () =>
      (await api.admin.masters.list('locations', { kind: 'state', limit: 100 })).items,
    staleTime: 5 * 60_000,
  });
}
