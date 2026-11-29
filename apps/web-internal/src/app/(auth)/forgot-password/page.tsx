import { ForgotPasswordForm } from '@recruit/auth-ui';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Reset password' };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm portal="internal" signInHref="/login" />;
}
