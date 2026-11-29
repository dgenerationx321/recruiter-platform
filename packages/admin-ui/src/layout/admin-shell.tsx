'use client';

import { cn } from '@recruit/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

export interface AdminNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  /** Cosmetic: hide links the user has no permission for (the API enforces access). */
  visible?: boolean;
}

/**
 * Admin area layout: a sticky side menu from 1024px, a horizontally scrollable tab bar on
 * smaller screens so every section stays one tap away.
 */
export function AdminShell({ nav, children }: { nav: AdminNavItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const items = nav.filter((item) => item.visible !== false);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-10">
      <nav aria-label="Admin" className="-mx-4 min-w-0 lg:mx-0">
        <p className="mb-2 hidden px-3 text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase lg:block">
          Admin
        </p>
        <ul className="flex gap-1 overflow-x-auto px-4 pb-1 [scrollbar-width:none] lg:sticky lg:top-24 lg:flex-col lg:overflow-visible lg:px-0">
          {items.map((item) => (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={isActive(item.href) ? 'page' : undefined}
                className={cn(
                  'flex min-h-10 items-center gap-2.5 rounded-md px-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&_svg]:size-4',
                  isActive(item.href) &&
                    'bg-primary-soft text-primary-soft-foreground hover:bg-primary-soft',
                )}
              >
                {item.icon}
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
