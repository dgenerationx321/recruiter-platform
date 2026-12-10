'use client';

import { ClientDashboardView } from '@recruit/applications-ui';
import { useCan } from '@recruit/auth-client/react';
import { Welcome } from '@recruit/auth-ui';
import { BriefcaseBusiness, CalendarDays, ShieldCheck, UsersRound } from 'lucide-react';

export default function HomePage() {
  const canSeeTeam = useCan('iam.user.read', 'org');
  const canSeeJobs = useCan('jobs.job.read', 'org');
  const canSeeInterviews = useCan('interviews.feedback.create');
  const canReview = useCan('submissions.submission.read');
  return (
    <Welcome
      {...(canReview ? { children: <ClientDashboardView /> } : {})}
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
