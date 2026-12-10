'use client';

import { ResumeBuilderEditor } from '@recruit/candidates-ui';
import { useParams } from 'next/navigation';

export default function ResumeEditorPage() {
  const { id } = useParams<{ id: string }>();
  return <ResumeBuilderEditor id={id} basePath="/account/resume-builder" />;
}
