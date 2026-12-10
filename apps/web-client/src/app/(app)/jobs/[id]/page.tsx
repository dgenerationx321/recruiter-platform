'use client';

import { CommentsThread } from '@recruit/applications-ui';
import { useCan } from '@recruit/auth-client/react';
import { JobDetailView } from '@recruit/jobs-ui';
import { useParams } from 'next/navigation';

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const canReview = useCan('submissions.submission.read');
  return (
    <div className="grid gap-8">
      <JobDetailView
        mode="client"
        jobId={id}
        basePath="/jobs"
        pipelineHref={canReview ? `/jobs/${id}/candidates` : undefined}
      />
      <div className="max-w-3xl rounded-2xl border bg-card p-5">
        <CommentsThread side="client" subject={{ type: 'job', id }} title="Talk to our team" />
      </div>
    </div>
  );
}
