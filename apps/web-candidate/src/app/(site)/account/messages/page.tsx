'use client';

import { MyMessages } from '@recruit/applications-ui';
import { Suspense } from 'react';

export default function MessagesPage() {
  return (
    <Suspense>
      <MyMessages />
    </Suspense>
  );
}
