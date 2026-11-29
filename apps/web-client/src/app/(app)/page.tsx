'use client';

import { Welcome } from '@recruit/auth-ui';
import { ShieldCheck } from 'lucide-react';

export default function HomePage() {
  return (
    <Welcome
      comingNext="Your requisitions, submitted profiles waiting for a decision and interview schedule will appear here as those features ship."
      links={[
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
