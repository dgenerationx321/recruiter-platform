'use client';

import { FollowUpsList } from '@recruit/applications-ui';

export default function FollowUpsPage() {
  return <FollowUpsList pipelinePath={(jobId) => `/jobs/${jobId}/pipeline`} />;
}
