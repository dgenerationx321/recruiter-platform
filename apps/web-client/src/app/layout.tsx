import { AppProviders } from '@recruit/auth-ui';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { publicEnv } from '../env';
import { display, sans } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Client portal · TalentBridge', template: '%s · TalentBridge' },
  description:
    'Review shortlisted candidates, give interview feedback and track your requisitions.',
  robots: { index: false, follow: false },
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
        <AppProviders apiUrl={publicEnv.NEXT_PUBLIC_API_URL} signInPath="/login">
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
