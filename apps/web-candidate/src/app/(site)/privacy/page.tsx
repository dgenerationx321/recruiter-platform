import { Alert } from '@recruit/ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Privacy Notice' };

export default function Page() {
  return (
    <div className="mx-auto grid max-w-3xl gap-6 px-4 py-12 sm:px-6">
      <h1 className="font-display text-4xl font-medium tracking-[-0.01em]">Privacy Notice</h1>
      <Alert tone="warning" title="Draft">
        This page is being finalised with legal counsel under the Digital Personal Data Protection
        Act, 2023 (docs/prd.md §8.1). The final text will be published before launch.
      </Alert>
    </div>
  );
}
