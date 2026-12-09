'use client';

import { PipelineView } from '@recruit/applications-ui';
import { useParams } from 'next/navigation';

export default function JobPipelinePage() {
  const { id } = useParams<{ id: string }>();
  return <PipelineView jobId={id} jobPath={`/jobs/${id}`} candidatesPath="/candidates" />;
}
