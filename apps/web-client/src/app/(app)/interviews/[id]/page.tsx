'use client';

import { ClientInterviewView } from '@recruit/applications-ui';
import { useParams } from 'next/navigation';

export default function InterviewPage() {
  const { id } = useParams<{ id: string }>();
  return <ClientInterviewView id={id} />;
}
