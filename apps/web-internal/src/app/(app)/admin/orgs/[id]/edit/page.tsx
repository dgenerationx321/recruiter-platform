'use client';

import { EditOrgPage } from '@recruit/admin-ui';
import { useParams } from 'next/navigation';

export default function Page() {
  const { id } = useParams<{ id: string }>();
  return <EditOrgPage id={id} />;
}
