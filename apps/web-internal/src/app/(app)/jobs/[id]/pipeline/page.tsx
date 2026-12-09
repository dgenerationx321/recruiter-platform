'use client';

import { PipelineView } from '@recruit/applications-ui';
import { useParams, useSearchParams } from 'next/navigation';

export default function JobPipelinePage() {
  const { id } = useParams<{ id: string }>();
  const open = useSearchParams().get('open');
  return (
    <PipelineView
      jobId={id}
      jobPath={`/jobs/${id}`}
      candidatesPath="/candidates"
      initialOpen={open}
    />
  );
}
