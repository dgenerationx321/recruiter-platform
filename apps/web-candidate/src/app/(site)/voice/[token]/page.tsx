import type { Metadata } from 'next';
import { VoiceRecorder } from '../../../../components/voice-recorder';

export const metadata: Metadata = {
  title: 'Voice interview',
  // Private links: keep them out of search engines and referrer headers.
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export default async function VoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <VoiceRecorder token={token} />
    </div>
  );
}
