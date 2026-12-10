import type { ReactNode } from 'react';
import { SiteHeader } from '../../components/site-header';
import { translate } from '@recruit/contracts';
import { getLocale } from '../../lib/locale';
import { getSiteContent } from '../../lib/site-content';

/** Fixed links; CMS pages marked "in footer" follow, skipping these two (FR-ADM-11). */
const FIXED = new Set(['privacy', 'terms']);

export default async function SiteLayout({ children }: { children: ReactNode }) {
  const [{ footer }, locale] = await Promise.all([getSiteContent(), getLocale()]);
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k);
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
            {t('footer.hire')}
          </a>
          {footer
            .filter((p) => !FIXED.has(p.slug))
            .map((p) => (
              <a
                key={p.slug}
                href={`/p/${p.slug}`}
                className="hover:text-foreground hover:underline"
              >
                {p.title}
              </a>
            ))}
          <a href="/privacy" className="hover:text-foreground hover:underline">
            {t('footer.privacy')}
          </a>
          <a href="/terms" className="hover:text-foreground hover:underline">
            {t('footer.terms')}
          </a>
        </div>
      </footer>
    </div>
  );
}
