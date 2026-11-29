'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { Building2, ShieldCheck, SlidersHorizontal, UserCog, UsersRound } from 'lucide-react';

export default function HomePage() {
  const canManageSettings = useCan('settings.setting.manage', 'all');
  const canReadOrgs = useCan('organizations.org.read');
  const canReadUsers = useCan('iam.user.read', 'all');
  const canReadTeams = useCan('organizations.team.read');
  return (
    <Welcome
      comingNext="Your jobs, pipeline kanban, AI screening and QC queue will appear here as those modules ship. Sign-in and permissions are already in place for them."
      links={[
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
