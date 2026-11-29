'use client';

import { TeamsManager } from '@recruit/admin-ui';
import { useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';

export default function TeamsPage() {
  const canManage = useCan('organizations.team.manage', 'all');
  return (
    <>
      <PageHeading
        title="Teams"
        description="Recruiters and screeners grouped under a team lead, who can see and manage their team's work."
      />
      <TeamsManager canManage={canManage} />
    </>
  );
}
