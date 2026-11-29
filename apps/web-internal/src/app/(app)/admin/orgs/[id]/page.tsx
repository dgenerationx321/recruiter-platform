'use client';

import { OrgDetailView } from '@recruit/admin-ui';
import { useCan } from '@recruit/auth-client/react';
import { useParams } from 'next/navigation';

export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  const canManage = useCan('organizations.org.manage', 'all');
  return <OrgDetailView id={id} canManage={canManage} />;
}
