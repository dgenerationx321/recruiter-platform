'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { ShieldCheck, SlidersHorizontal } from 'lucide-react';

export default function HomePage() {
  const canManageSettings = useCan('settings.setting.manage', 'all');
  return (
    <Welcome
      comingNext="Your jobs, pipeline kanban, AI screening and QC queue will appear here as those modules ship. Sign-in and permissions are already in place for them."
      links={[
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
