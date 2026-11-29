import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../env';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Candidate site · TalentBridge', template: '%s · TalentBridge' },
  description:
    'Search jobs from leading employers, apply in minutes and track every application in one place.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
