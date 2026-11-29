'use client';

import { useCan } from '@recruit/auth-client/react';
import { JobsTabs } from '@recruit/jobs-ui';

export function WorkspaceJobsTabs() {
  const canApprove = useCan('jobs.job.approve');
  const canAssign = useCan('jobs.assignment.manage');
  return (
    <JobsTabs
      tabs={[
        { href: '/jobs', label: 'All jobs' },
        { href: '/jobs/approvals', label: 'Approvals', visible: canApprove },
        { href: '/jobs/workload', label: 'Workload', visible: canAssign },
      ]}
    />
  );
}
