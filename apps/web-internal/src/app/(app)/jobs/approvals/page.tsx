'use client';

import { PageHeading } from '@recruit/auth-ui';
import { ApprovalQueue } from '@recruit/jobs-ui';
import { WorkspaceJobsTabs } from '../tabs';

/** FR-REC-03: the approval queue. */
export default function ApprovalsPage() {
  return (
    <>
      <PageHeading
        title="Jobs"
        description="Review each job before it goes live. Oldest requests are at the top."
      />
      <WorkspaceJobsTabs />
      <ApprovalQueue basePath="/jobs" />
    </>
  );
}
