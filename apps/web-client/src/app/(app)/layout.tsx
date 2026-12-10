'use client';

import { useCan } from '@recruit/auth-client/react';
import { AppHeader, PortalGuard } from '@recruit/auth-ui';
import type { ReactNode } from 'react';

export default function AppLayout({ children }: { children: ReactNode }) {
  const canSeeTeam = useCan('iam.user.read', 'org');
  const canSeeJobs = useCan('jobs.job.read', 'org');
  const canSeeInterviews = useCan('interviews.feedback.create');
  const canSeeInvoices = useCan('billing.invoice.read');
  return (
    <div className="min-h-dvh">
      <AppHeader
        product="Client portal"
        securityHref="/account/security"
        signInHref="/login"
        nav={[
          { href: '/', label: 'Home' },
          { href: '/jobs', label: 'Jobs', visible: canSeeJobs },
          { href: '/interviews', label: 'Interviews', visible: canSeeInterviews },
          { href: '/invoices', label: 'Invoices', visible: canSeeInvoices },
          { href: '/team', label: 'Team', visible: canSeeTeam },
        ]}
      />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <PortalGuard allow={['client']} signInHref="/login">
          {children}
        </PortalGuard>
      </main>
    </div>
  );
}
