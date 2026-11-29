import { AppHeader, PortalGuard } from '@recruit/auth-ui';
import type { ReactNode } from 'react';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <AppHeader
        product="Client portal"
        securityHref="/account/security"
        signInHref="/login"
        nav={[{ href: '/', label: 'Home' }]}
      />
      <main id="main" className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <PortalGuard allow={['client']} signInHref="/login">
          {children}
        </PortalGuard>
      </main>
    </div>
  );
}
