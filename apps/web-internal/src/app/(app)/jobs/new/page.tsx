'use client';

import { useCan } from '@recruit/auth-client/react';
import { NewJobPage } from '@recruit/jobs-ui';

export default function NewJob() {
  const canPublish = useCan('jobs.job.approve');
  return <NewJobPage mode="internal" basePath="/jobs" canPublish={canPublish} />;
}
