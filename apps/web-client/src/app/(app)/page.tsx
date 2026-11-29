'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { BriefcaseBusiness, ShieldCheck, UsersRound } from 'lucide-react';

export default function HomePage() {
  const canSeeTeam = useCan('iam.user.read', 'org');
  const canSeeJobs = useCan('jobs.job.read', 'org');
  return (
    <Welcome
      comingNext="Submitted profiles waiting for a decision and your interview schedule will appear here as those features ship."
      links={[
        {
          href: '/jobs',
          title: 'Jobs',
          description: 'Post a requisition and follow it from review to live.',
          icon: <BriefcaseBusiness />,
          visible: canSeeJobs,
        },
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
