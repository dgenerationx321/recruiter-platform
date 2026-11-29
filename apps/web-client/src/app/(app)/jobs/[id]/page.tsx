'use client';

import { JobDetailView } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  return <JobDetailView mode="client" jobId={id} basePath="/jobs" />;
}
