'use client';

import { EditCandidatePage } from '@recruit/candidates-ui';
import { useParams } from 'next/navigation';

export default function EditCandidate() {
  const { id } = useParams<{ id: string }>();
  return <EditCandidatePage id={id} basePath="/candidates" />;
}
