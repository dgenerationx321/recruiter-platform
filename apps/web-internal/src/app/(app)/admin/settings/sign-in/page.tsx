import { PageHeading, SignInMethodsSettings } from '@recruit/auth-ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Sign-in methods' };

export default function SignInSettingsPage() {
  return (
    <div className="max-w-3xl">
      <PageHeading
        title="Sign-in methods"
        description="Control how candidates sign in to the job board. Staff and client users always use a password with two-step verification."
      />
      <SignInMethodsSettings />
    </div>
  );
}
