import { Alert } from '@recruit/ui';
import type { Metadata } from 'next';
import { SitePage } from '../../../components/site-page';
import { getSitePage } from '../../../lib/site-content';

export const metadata: Metadata = { title: 'Privacy Notice' };

export const revalidate = 60;

/** The published "privacy" page from the CMS (FR-ADM-11), or a draft notice until there is one. */
export default async function Page() {
  const page = await getSitePage('privacy');
  if (page) return <SitePage page={page} />;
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
