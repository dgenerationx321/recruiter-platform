'use client';

import { SubmissionsReview } from '@recruit/applications-ui';
import { useParams } from 'next/navigation';

export default function JobCandidatesPage() {
  const { id } = useParams<{ id: string }>();
  return <SubmissionsReview jobId={id} jobPath={`/jobs/${id}`} />;
}
