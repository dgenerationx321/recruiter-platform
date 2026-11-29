import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../env';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Client portal · TalentBridge', template: '%s · TalentBridge' },
  description:
    'Raise requisitions, review shortlisted profiles and give interview feedback, all in one place.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
