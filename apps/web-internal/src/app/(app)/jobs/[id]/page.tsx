'use client';

import { useCan } from '@recruit/auth-client/react';
import { JobDetailView } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const canPublish = useCan('jobs.job.approve');
  return <JobDetailView mode="internal" jobId={id} basePath="/jobs" canPublish={canPublish} />;
}
