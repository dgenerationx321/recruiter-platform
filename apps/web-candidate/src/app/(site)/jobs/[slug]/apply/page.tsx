'use client';

import { ApplyFlow } from '@recruit/applications-ui';
import { PortalGuard } from '@recruit/auth-ui';
import { useParams } from 'next/navigation';

/** FR-CAN-06: apply with the saved profile. Needs a candidate session. */
export default function ApplyPage() {
  const { slug } = useParams<{ slug: string }>();
  return (
    <div className="mx-auto grid max-w-2xl gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PortalGuard allow={['candidate']} signInHref={`/login?next=/jobs/${slug}/apply`}>
        <ApplyFlow slug={slug} />
      </PortalGuard>
    </div>
  );
}
