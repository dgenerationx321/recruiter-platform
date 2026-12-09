'use client';

import { PortalGuard } from '@recruit/auth-ui';
import { Alert, Button } from '@recruit/ui';
import Link from 'next/link';
import { useParams } from 'next/navigation';

/** Placeholder until applications ship (phase 5b): keeps the job board's apply links working. */
export default function ApplyPage() {
  const { slug } = useParams<{ slug: string }>();
  return (
    <div className="mx-auto grid max-w-xl gap-6 px-4 py-12 sm:px-6">
      <PortalGuard allow={['candidate']} signInHref={`/login?next=/jobs/${slug}/apply`}>
        <Alert tone="info" title="Applying online opens very soon">
          Keep your profile and resume up to date in the meantime; you will apply with them in one
          step.
        </Alert>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href="/account">Update your profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/jobs/${slug}`}>Back to the job</Link>
          </Button>
        </div>
      </PortalGuard>
    </div>
  );
}
