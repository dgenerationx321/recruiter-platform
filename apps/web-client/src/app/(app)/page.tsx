'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { ShieldCheck, UsersRound } from 'lucide-react';

export default function HomePage() {
  const canSeeTeam = useCan('iam.user.read', 'org');
  return (
    <Welcome
      comingNext="Your requisitions, submitted profiles waiting for a decision and interview schedule will appear here as those features ship."
      links={[
        {
          href: '/team',
          title: 'Your team',
          description: 'Invite hiring managers and interviewers from your company.',
          icon: <UsersRound />,
          visible: canSeeTeam,
        },
        {
          href: '/account/security',
          title: 'Account security',
          description: 'See where you are signed in and sign out other devices.',
          icon: <ShieldCheck />,
        },
      ]}
    />
  );
}
