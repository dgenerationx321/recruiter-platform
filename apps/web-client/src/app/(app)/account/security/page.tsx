import { AccountSecurity, PageHeading } from '@recruit/auth-ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Account security' };

export default function AccountSecurityPage() {
  return (
    <div className="max-w-3xl">
      <PageHeading
        title="Account security"
        description="Review the devices signed in to your account. Two-step verification is always on for client accounts."
      />
      <AccountSecurity signInHref="/login" />
    </div>
  );
}
