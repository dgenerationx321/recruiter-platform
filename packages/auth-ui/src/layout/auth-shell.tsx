import { Wordmark } from '@recruit/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Sign-in layout shared by the portals. Form column on the left (max 400px of reading width),
 * product showcase on the right from 1024px up; below that the showcase is dropped so phones get
 * the form straight away.
 */
export function AuthShell({
  product,
  showcase,
  children,
  homeHref = '/',
}: {
  product?: string;
  showcase: ReactNode;
  children: ReactNode;
  homeHref?: string;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex min-w-0 flex-col px-4 py-5 sm:px-10 sm:py-8 lg:px-14 xl:px-20">
        <header>
          <Link href={homeHref} className="inline-flex rounded-md" aria-label="TalentBridge home">
            <Wordmark product={product} />
          </Link>
        </header>
        <main id="main" className="flex flex-1 items-start pt-10 pb-10 sm:items-center sm:py-14">
          <div className="mx-auto w-full max-w-[400px] animate-rise-in lg:mx-0">{children}</div>
        </main>
        <footer className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} TalentBridge</span>
          <a className="hover:text-foreground hover:underline" href="/privacy">
            Privacy
          </a>
          <a className="hover:text-foreground hover:underline" href="/terms">
            Terms
          </a>
          <a
            className="hover:text-foreground hover:underline"
            href="mailto:support@talentbridge.in"
          >
            Help
          </a>
        </footer>
      </div>
      <aside className="relative hidden overflow-hidden bg-[#0c4642] lg:block" aria-hidden>
        {showcase}
      </aside>
    </div>
  );
}

/**
 * Right-hand panel: a short editorial line over a faint grid, with real product UI fragments
 * below it. Decorative only (aria-hidden on the parent); nothing here is needed to sign in.
 */
export function Showcase({
  eyebrow,
  headline,
  description,
  children,
}: {
  eyebrow: string;
  headline: ReactNode;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex h-full flex-col px-12 pt-16 pb-12 xl:px-16 xl:pt-20">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'linear-gradient(to bottom, black 30%, transparent 95%)',
        }}
      />
      <div
        className="pointer-events-none absolute -right-24 -bottom-32 size-[420px] rounded-full opacity-25 blur-3xl"
        style={{ background: 'radial-gradient(circle, #d9922e 0%, transparent 65%)' }}
      />
      <p className="relative text-xs font-semibold tracking-[0.14em] text-[#9fd3cb] uppercase">
        {eyebrow}
      </p>
      <h2 className="relative mt-4 max-w-[17ch] font-display text-[2.6rem] leading-[1.08] font-medium tracking-[-0.015em] text-balance text-white xl:text-5xl">
        {headline}
      </h2>
      {description ? (
        <p className="relative mt-5 max-w-[46ch] text-[15px] leading-relaxed text-[#cfe7e2]">
          {description}
        </p>
      ) : null}
      <div className="relative mt-auto pt-12">{children}</div>
    </div>
  );
}
