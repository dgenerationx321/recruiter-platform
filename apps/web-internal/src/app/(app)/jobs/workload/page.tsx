'use client';

import { PageHeading } from '@recruit/auth-ui';
import { WorkloadView } from '@recruit/jobs-ui';
import { WorkspaceJobsTabs } from '../tabs';

/** FR-REC-04: open jobs per recruiter and screener, to balance assignments. */
export default function WorkloadPage() {
  return (
    <>
      <PageHeading
        title="Jobs"
        description="How many open jobs each person carries. Assign new work to whoever has room."
      />
      <WorkspaceJobsTabs />
      <WorkloadView />
    </>
  );
}
