'use client';

import { ResumeHelpPage } from '@recruit/candidates-ui';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

function WithJob() {
  const search = useSearchParams();
  const id = search.get('job');
  const title = search.get('title');
  return (
    <ResumeHelpPage
      job={id && /^[0-9A-Z]{26}$/.test(id) ? { id, title: title ?? 'this job' } : null}
    />
  );
}

/** FR-CAN-12: resume help, optionally for a job (`?job=<id>&title=…`). */
export default function Page() {
  return (
    <Suspense>
      <WithJob />
    </Suspense>
  );
}
