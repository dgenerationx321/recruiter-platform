'use client';

import { useCan } from '@recruit/auth-client/react';
import { AppHeader, PortalGuard } from '@recruit/auth-ui';
import type { ReactNode } from 'react';

export default function AppLayout({ children }: { children: ReactNode }) {
  // Any admin area the user can open; the admin menu shows the individual sections.
  const canAdmin = [
    useCan('organizations.org.read'),
    useCan('iam.user.read', 'all'),
    useCan('organizations.team.read'),
    useCan('settings.setting.manage', 'all'),
    useCan('masters.master.manage', 'all'),
    useCan('audit.log.read', 'all'),
    useCan('communications.template.manage'),
    useCan('iam.role.read', 'all'),
    useCan('billing.invoice.read', 'all'),
    useCan('cms.content.manage', 'all'),
  ].some(Boolean);
  const canSeeLeads = useCan('leads.lead.read');
  const canSeeJobs = useCan('jobs.job.read');
  const canSeeCandidates = useCan('candidates.candidate.search');
  const canQc = useCan('screening.qc.decide');
  const canFollowUp = useCan('offers.offer.manage');
  const canReport = useCan('reports.report.read');
  return (
    <div className="min-h-dvh">
      <AppHeader
        product="Workspace"
        securityHref="/account/security"
        signInHref="/login"
        nav={[
          { href: '/', label: 'Home' },
          { href: '/tasks', label: 'Tasks' },
          { href: '/jobs', label: 'Jobs', visible: canSeeJobs },
          { href: '/candidates', label: 'Candidates', visible: canSeeCandidates },
          { href: '/qc', label: 'QC queue', visible: canQc },
          { href: '/follow-ups', label: 'Check-ins', visible: canFollowUp },
          { href: '/reports', label: 'Reports', visible: canReport },
          { href: '/leads', label: 'Leads', visible: canSeeLeads },
          { href: '/admin', label: 'Admin', visible: canAdmin },
        ]}
      />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <PortalGuard allow={['internal']} signInHref="/login">
          {children}
        </PortalGuard>
      </main>
    </div>
  );
}
