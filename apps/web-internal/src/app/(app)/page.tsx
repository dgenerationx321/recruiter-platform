'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import {
  BriefcaseBusiness,
  Building2,
  ClipboardCheck,
  ShieldCheck,
  SlidersHorizontal,
  UserCog,
  UsersRound,
} from 'lucide-react';

export default function HomePage() {
  const canManageSettings = useCan('settings.setting.manage', 'all');
  const canReadOrgs = useCan('organizations.org.read');
  const canReadUsers = useCan('iam.user.read', 'all');
  const canReadTeams = useCan('organizations.team.read');
  const canSeeJobs = useCan('jobs.job.read');
  const canApprove = useCan('jobs.job.approve');
  return (
    <Welcome
      comingNext="Pipeline kanban, AI screening and the QC queue will appear here as those modules ship."
      links={[
        {
          href: '/jobs',
          title: 'Jobs',
          description: 'Requisitions you work on, raise or approve.',
          icon: <BriefcaseBusiness />,
          visible: canSeeJobs,
        },
        {
          href: '/jobs/approvals',
          title: 'Approvals',
          description: 'Jobs waiting for your review before they go live.',
          icon: <ClipboardCheck />,
          visible: canApprove,
        },
        {
          href: '/admin/orgs',
          title: 'Clients',
          description: 'Client companies, their account managers and portal users.',
          icon: <Building2 />,
          visible: canReadOrgs,
        },
        {
          href: '/admin/users',
          title: 'Users',
          description: 'Invite teammates, change roles and reset two-step verification.',
          icon: <UserCog />,
          visible: canReadUsers,
        },
        {
          href: '/admin/teams',
          title: 'Teams',
          description: 'Recruiters and screeners grouped under team leads.',
          icon: <UsersRound />,
          visible: canReadTeams,
        },
        {
          href: '/account/security',
          title: 'Account security',
          description: 'See where you are signed in and sign out other devices.',
          icon: <ShieldCheck />,
        },
        {
          href: '/admin/settings/sign-in',
          title: 'Candidate sign-in methods',
          description: 'Turn email and SMS one-time codes on or off for candidates.',
          icon: <SlidersHorizontal />,
          visible: canManageSettings,
        },
      ]}
    />
  );
}
