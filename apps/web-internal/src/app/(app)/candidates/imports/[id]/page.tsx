'use client';

import { ImportDetail } from '@recruit/candidates-ui';
import { useParams } from 'next/navigation';

export default function CandidateImport() {
  const { id } = useParams<{ id: string }>();
  return <ImportDetail id={id} basePath="/candidates" />;
}
