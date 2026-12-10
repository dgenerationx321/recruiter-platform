'use client';

import { useApiClient } from '@recruit/auth-client/react';
import { describeError, usePortalUser } from '@recruit/auth-ui';
import { Button, cn, toast } from '@recruit/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

export const SAVED_IDS_KEY = ['candidate', 'saved-job-ids'] as const;

/** FR-CAN-17: save a job for later; visitors are sent to sign in first. */
export function SaveJobButton({
  jobId,
  slug,
  className,
}: {
  jobId: string;
  slug: string;
  className?: string;
}) {
  const api = useApiClient();
  const queryClient = useQueryClient();
  const signedIn = Boolean(usePortalUser(['candidate']));
  const [busy, setBusy] = useState(false);
  const ids = useQuery({
    queryKey: SAVED_IDS_KEY,
    queryFn: () => api.candidate.jobs.savedIds(),
    enabled: signedIn,
  });
  const saved = ids.data?.includes(jobId) ?? false;

  if (!signedIn) {
    return (
      <Button asChild size="lg" variant="outline" className={className}>
        <Link href={`/login?next=${encodeURIComponent(`/jobs/${slug}`)}`}>
          <Bookmark aria-hidden /> Save
        </Link>
      </Button>
    );
  }

  async function toggle() {
    setBusy(true);
    try {
      await (saved ? api.candidate.jobs.unsave(jobId) : api.candidate.jobs.save(jobId));
      queryClient.setQueryData<string[]>(SAVED_IDS_KEY, (cur = []) =>
        saved ? cur.filter((id) => id !== jobId) : [...cur, jobId],
      );
      void queryClient.invalidateQueries({ queryKey: ['candidate', 'saved-jobs'] });
      toast.success(saved ? 'Removed from saved jobs' : 'Saved. Find it under Saved jobs.');
    } catch (e) {
      toast.error(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      size="lg"
      variant="outline"
      className={className}
      aria-pressed={saved}
      loading={busy}
      onClick={() => void toggle()}
    >
      <Bookmark aria-hidden className={cn(saved && 'fill-current text-primary')} />
      {saved ? 'Saved' : 'Save'}
    </Button>
  );
}
