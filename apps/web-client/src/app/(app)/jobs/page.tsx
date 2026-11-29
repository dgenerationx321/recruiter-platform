'use client';

import { useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';
import { JobsList } from '@recruit/jobs-ui';

/** FR-CLI-03/05: the company's requisitions and where each one stands. */
export default function JobsPage() {
  const canCreate = useCan('jobs.job.create', 'org');
  return (
    <>
      <PageHeading
        title="Jobs"
        description="Your requisitions and their status. New jobs go live once our team approves them."
      />
      <JobsList mode="client" basePath="/jobs" canCreate={canCreate} />
    </>
  );
}
