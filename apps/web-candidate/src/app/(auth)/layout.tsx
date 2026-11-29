import { AuthShell } from '@recruit/auth-ui';
import type { ReactNode } from 'react';
import { CandidateShowcase } from '../../components/showcase';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <AuthShell showcase={<CandidateShowcase />}>{children}</AuthShell>;
}
