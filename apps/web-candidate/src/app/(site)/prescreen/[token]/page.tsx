import type { Metadata } from 'next';
import { PreScreenChat } from '../../../../components/prescreen-chat';

export const metadata: Metadata = {
  title: 'A few quick questions',
  // Private links: keep them out of search engines and referrer headers.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function PreScreenPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <PreScreenChat token={token} />
    </div>
  );
}
