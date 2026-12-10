'use client';

import { CommentsThread } from '@recruit/applications-ui';
import { useCan } from '@recruit/auth-client/react';
import { JobDetailView } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const canPublish = useCan('jobs.job.approve');
  const canSeeCandidates = useCan('applications.application.read');
  return (
    <div className="grid gap-8">
      <JobDetailView
        mode="internal"
        jobId={id}
        basePath="/jobs"
        canPublish={canPublish}
        pipelineHref={canSeeCandidates ? `/jobs/${id}/pipeline` : undefined}
      />
      <div className="max-w-3xl rounded-2xl border bg-card p-5">
        <CommentsThread side="team" subject={{ type: 'job', id }} title="Notes and client thread" />
      </div>
    </div>
  );
}
