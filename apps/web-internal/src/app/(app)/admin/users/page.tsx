'use client';

import { roleOptionsFor, UsersManager } from '@recruit/admin-ui';
import { useApiClient, useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';

export default function UsersPage() {
  const api = useApiClient();
  const canManage = useCan('iam.user.manage', 'all');
  return (
    <>
      <PageHeading
        title="Users"
        description="Everyone at TalentBridge who uses the workspace. Invites expire after 7 days."
      />
      <UsersManager
        api={api.admin.users}
        queryKey={['users', 'internal']}
        roleOptions={roleOptionsFor('internal')}
        canManage={canManage}
        noun="teammate"
      />
    </>
  );
}
