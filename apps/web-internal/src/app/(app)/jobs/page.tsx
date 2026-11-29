'use client';

import { useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';
import { JobsList } from '@recruit/jobs-ui';
import { WorkspaceJobsTabs } from './tabs';

/** FR-REC-01/02: jobs the signed-in user can see (own, team or all, by role). */
export default function JobsPage() {
  const canCreate = useCan('jobs.job.create');
  return (
    <>
      <PageHeading
        title="Jobs"
        description="Requisitions you work on, raise or approve. Filter to what needs you today."
      />
      <WorkspaceJobsTabs />
      <JobsList mode="internal" basePath="/jobs" canCreate={canCreate} />
    </>
  );
}
