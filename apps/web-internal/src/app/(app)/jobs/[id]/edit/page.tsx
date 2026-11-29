'use client';

import { EditJobPage } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function EditJob() {
  const { id } = useParams<{ id: string }>();
  return <EditJobPage mode="internal" jobId={id} basePath="/jobs" />;
}
