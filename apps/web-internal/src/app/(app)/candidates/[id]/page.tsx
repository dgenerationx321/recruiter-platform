'use client';

import { CandidateDetailView } from '@recruit/candidates-ui';
import { useParams } from 'next/navigation';

export default function CandidatePage() {
  const { id } = useParams<{ id: string }>();
  return <CandidateDetailView id={id} basePath="/candidates" />;
}
