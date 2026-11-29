'use client';

import { OrgsList } from '@recruit/admin-ui';
import { useCan } from '@recruit/auth-client/react';
import { PageHeading } from '@recruit/auth-ui';

export default function ClientsPage() {
  const canCreate = useCan('organizations.org.manage', 'all');
  return (
    <>
      <PageHeading
        title="Clients"
        description="Companies we hire for. Account managers see the clients they manage."
      />
      <OrgsList canCreate={canCreate} />
    </>
  );
}
