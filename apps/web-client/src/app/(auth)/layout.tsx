import { AuthShell } from '@recruit/auth-ui';
import type { ReactNode } from 'react';
import { ClientShowcase } from '../../components/showcase';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthShell product="Client portal" showcase={<ClientShowcase />}>
      {children}
    </AuthShell>
  );
}
