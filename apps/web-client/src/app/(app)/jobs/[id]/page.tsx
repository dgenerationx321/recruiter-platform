'use client';

import { useCan } from '@recruit/auth-client/react';
import { JobDetailView } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const canReview = useCan('submissions.submission.read');
  return (
    <JobDetailView
      mode="client"
      jobId={id}
      basePath="/jobs"
      pipelineHref={canReview ? `/jobs/${id}/candidates` : undefined}
    />
  );
}
