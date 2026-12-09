import { AppProviders } from '@recruit/auth-ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { publicEnv } from '../env';
import { display, sans } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
  title: { default: 'TalentBridge · Jobs that fit', template: '%s · TalentBridge' },
  description:
    'Find verified jobs from leading employers in India, apply in minutes and track every application.',
};

export const viewport: Viewport = { themeColor: '#fafaf7' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={`${sans.variable} ${display.variable}`}>
      <body className="min-h-dvh">
        <a
          href="#main"
          className="sr-only rounded-md bg-card px-4 py-2 font-semibold shadow-pop focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>
        <AppProviders
          apiUrl={publicEnv.NEXT_PUBLIC_API_URL}
          signInPath="/login"
          protectedPrefixes={['/account']}
        >
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
