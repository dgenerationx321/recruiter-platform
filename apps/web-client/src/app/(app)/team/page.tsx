'use client';

import { roleOptionsFor, UsersManager } from '@recruit/admin-ui';
import { useApiClient, useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';

/** FR-CLI-02: the client admin manages their company's users. */
export default function TeamPage() {
  const api = useApiClient();
  const canManage = useCan('iam.user.manage', 'org');
  return (
    <>
      <PageHeading
        title="Your team"
        description="Invite hiring managers and interviewers from your company. Everyone signs in with a password and two-step verification."
      />
      <UsersManager
        api={api.client.users}
        queryKey={['users', 'client-team']}
        roleOptions={roleOptionsFor('client')}
        canManage={canManage}
        noun="team member"
        inviteHint="Invite the hiring managers and interviewers who will review profiles and give feedback."
      />
    </>
  );
}
