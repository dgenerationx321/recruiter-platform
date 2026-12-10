'use client';

import { LeadDetailView } from '@recruit/admin-ui';
import { useParams } from 'next/navigation';

export default function LeadPage() {
  const { id } = useParams<{ id: string }>();
  return <LeadDetailView id={id} backHref="/leads" />;
}
