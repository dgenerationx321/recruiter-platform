'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { usePortalUser } from '@recruit/auth-ui';
import { Button } from '@recruit/ui';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { MY_APPLICATIONS_KEY } from '../lib/keys';

/**
 * The job page's call to action: "Apply now", or "Applied" with a link to the tracker once the
 * signed-in candidate has applied. Signed-out visitors go through sign-in to the apply page.
 */
export function ApplyButton({
  jobId,
  slug,
  className,
}: {
  jobId: string;
  slug: string;
  className?: string;
}) {
  const api = useApiClient();
  const signedIn = Boolean(usePortalUser(['candidate']));
  const mine = useQuery({
    queryKey: MY_APPLICATIONS_KEY,
    queryFn: () => api.candidate.applications.list(),
    enabled: signedIn,
  });
  const applied = mine.data?.find((a) => a.job.id === jobId);

  if (applied) {
    return (
      <Button asChild size="lg" variant="outline" className={className}>
        <Link href="/account/applications">
          <Check aria-hidden /> Applied · {applied.label}
        </Link>
      </Button>
    );
  }
  return (
    <Button asChild size="lg" className={className}>
      <Link href={`/jobs/${slug}/apply`}>Apply now</Link>
    </Button>
  );
}
