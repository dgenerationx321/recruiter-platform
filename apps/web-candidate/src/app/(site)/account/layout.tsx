'use client';

import { PortalGuard } from '@recruit/auth-ui';
import type { ReactNode } from 'react';
import { AccountNav } from '../../../components/account-nav';

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-10">
      <PortalGuard allow={['candidate']} signInHref="/login">
        <AccountNav />
        {children}
      </PortalGuard>
    </div>
  );
}
