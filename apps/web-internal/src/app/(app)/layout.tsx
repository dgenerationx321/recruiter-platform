'use client';

import { useCan } from '@recruit/auth-client/react';
import { AppHeader, PortalGuard } from '@recruit/auth-ui';
import type { ReactNode } from 'react';

export default function AppLayout({ children }: { children: ReactNode }) {
  const canManageSettings = useCan('settings.setting.manage', 'all');
  return (
    <div className="min-h-dvh">
      <AppHeader
        product="Workspace"
        securityHref="/account/security"
        signInHref="/login"
        nav={[
          { href: '/', label: 'Home' },
          { href: '/admin/settings/sign-in', label: 'Settings', visible: canManageSettings },
        ]}
      />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <PortalGuard allow={['internal']} signInHref="/login">
          {children}
        </PortalGuard>
      </main>
    </div>
  );
}
