'use client';

import { ReviewResume } from '@recruit/candidates-ui';
import { useParams } from 'next/navigation';

export default function ReviewResumePage() {
  const { id } = useParams<{ id: string }>();
  return (
    <div className="mx-auto w-full max-w-3xl">
      <ReviewResume documentId={id} basePath="/account" />
    </div>
  );
}
