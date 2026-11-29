import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../env';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Recruitment workspace · TalentBridge', template: '%s · TalentBridge' },
  description:
    'Jobs, pipelines, AI screening and QC for the recruitment team, plus the admin back-office.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
