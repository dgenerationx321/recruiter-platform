import {
  AccountSecurity,
  CalendarConnectionsCard,
  CalendarFeedCard,
  ExportsCard,
  PageHeading,
} from '@recruit/auth-ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Account security' };

export default function AccountSecurityPage() {
  return (
    <div className="grid max-w-3xl gap-6">
      <PageHeading
        title="Account security"
        description="Review the devices signed in to your account. Two-step verification is always on for staff accounts."
      />
      <AccountSecurity signInHref="/login" />
      <CalendarConnectionsCard />
      <CalendarFeedCard />
      <ExportsCard />
    </div>
  );
}
