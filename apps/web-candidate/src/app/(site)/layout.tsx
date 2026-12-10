import type { ReactNode } from 'react';
import { SiteHeader } from '../../components/site-header';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <span>© {new Date().getFullYear()} TalentBridge</span>
          <a href="/hire" className="hover:text-foreground hover:underline">
            Hire with us
          </a>
          <a href="/privacy" className="hover:text-foreground hover:underline">
            Privacy Notice
          </a>
          <a href="/terms" className="hover:text-foreground hover:underline">
            Terms of Use
          </a>
        </div>
      </footer>
    </div>
  );
}
