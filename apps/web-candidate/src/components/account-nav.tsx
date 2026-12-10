'use client';

import { useFeature } from '@recruit/auth-ui';
import { cn } from '@recruit/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [
  { href: '/account', label: 'Profile' },
  { href: '/account/applications', label: 'Applications' },
  { href: '/account/messages', label: 'Messages' },
  { href: '/account/saved', label: 'Saved and alerts' },
  { href: '/account/resume-builder', label: 'Resume builder' },
  { href: '/account/resume-help', label: 'Resume help' },
  { href: '/account/security', label: 'Sign-in and security' },
];

/** Tabs between the candidate's own pages. */
export function AccountNav() {
  const pathname = usePathname();
  const on = {
    '/account/messages': useFeature('candidateMessages'),
    '/account/resume-builder': useFeature('resumeBuilder'),
  } as Record<string, boolean>;
  const links = LINKS.filter((l) => on[l.href] !== false);
  return (
    <nav aria-label="Your account" className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
      <ul className="flex gap-1">
        {links.map((link) => {
          const active =
            link.href === '/account'
              ? !LINKS.some((l) => l.href !== '/account' && pathname.startsWith(l.href))
              : pathname.startsWith(link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  '-mb-px inline-flex h-11 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors',
                  active
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
