'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, PageHeading } from '@recruit/auth-ui';
import { Alert, Skeleton, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { ProfileForm } from '../form/profile-form';
import { MY_PROFILE_KEY } from './completeness';

/** FR-CAN-03: the candidate edits their profile. Email and mobile are their sign-in. */
export function EditMyProfile({ basePath }: { basePath: string }) {
  const api = useApiClient();
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: MY_PROFILE_KEY,
    queryFn: () => api.candidate.profile.get(),
  });

  if (query.isPending) {
    return (
      <div className="grid gap-6" aria-busy aria-label="Loading your profile">
        <Skeleton className="h-9 w-1/2" />
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (query.isError) {
    return (
      <Alert tone="error" title="Your profile could not be loaded">
        {describeError(query.error)}
      </Alert>
    );
  }
  const profile = query.data;

  return (
    <div className="grid gap-6">
      <PageHeading
        title="Edit your profile"
        description="Recruiters match you to jobs using these details. Your email and mobile number come from your sign-in."
      />
      <ProfileForm
        initial={profile}
        contactMode="none"
        audience="self"
        submitLabel="Save profile"
        onCancel={() => router.push(basePath)}
        onSubmit={async (payload) => {
          const saved = await api.candidate.profile.update({
            ...payload,
            version: profile.version,
          });
          queryClient.setQueryData(MY_PROFILE_KEY, saved);
          toast.success('Profile saved');
          router.push(basePath);
        }}
      />
    </div>
  );
}
