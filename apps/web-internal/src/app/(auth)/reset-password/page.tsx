import { ResetPasswordForm } from '@recruit/auth-ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <ResetPasswordForm token={token ?? null} signInHref="/login" />;
}
