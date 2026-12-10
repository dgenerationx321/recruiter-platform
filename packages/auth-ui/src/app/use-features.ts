'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { DEFAULT_FEATURE_FLAGS, type FeatureFlag } from '@recruit/contracts';
import { useQuery } from '@tanstack/react-query';

/**
 * FR-ADM-12: is a feature switched on? Cosmetic, for hiding entry points; the API and worker
 * enforce what matters. Defaults to on while loading so pages do not flicker.
 */
export function useFeature(flag: FeatureFlag): boolean {
  const api = useApiClient();
  const query = useQuery({
    queryKey: ['features'],
    queryFn: () => api.public.features(),
    staleTime: 5 * 60_000,
  });
  return (query.data ?? DEFAULT_FEATURE_FLAGS)[flag];
}
