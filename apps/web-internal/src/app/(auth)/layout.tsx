import { AuthShell } from '@recruit/auth-ui';
import type { ReactNode } from 'react';
import { InternalShowcase } from '../../components/showcase';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AuthShell product="Workspace" showcase={<InternalShowcase />}>
      {children}
    </AuthShell>
  );
}
