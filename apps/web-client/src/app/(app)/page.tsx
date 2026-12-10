'use client';

import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { BriefcaseBusiness, CalendarDays, ShieldCheck, UsersRound } from 'lucide-react';

export default function HomePage() {
  const canSeeTeam = useCan('iam.user.read', 'org');
  const canSeeJobs = useCan('jobs.job.read', 'org');
  const canSeeInterviews = useCan('interviews.feedback.create');
  return (
    <Welcome
      comingNext="A summary of profiles waiting for a decision and this week's interviews will appear here."
      links={[
        {
          href: '/jobs',
          title: 'Jobs',
          description: 'Post a requisition and follow it from review to live.',
          icon: <BriefcaseBusiness />,
          visible: canSeeJobs,
        },
        {
          href: '/interviews',
          title: 'Interviews',
          description: 'Upcoming rounds with shortlisted candidates, and your scorecards.',
          icon: <CalendarDays />,
          visible: canSeeInterviews,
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
