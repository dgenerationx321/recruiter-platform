'use client';

import { cn } from '@recruit/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface JobsTab {
  href: string;
  label: string;
  visible?: boolean;
}

/** Section tabs for the workspace's job views (all jobs, approvals, workload). */
export function JobsTabs({ tabs }: { tabs: JobsTab[] }) {
  const pathname = usePathname();
  const shown = tabs.filter((tab) => tab.visible !== false);
  if (shown.length < 2) return null;
  return (
    <nav aria-label="Jobs" className="mb-6 border-b">
      <ul className="-mb-px flex gap-1 overflow-x-auto">
        {shown.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'inline-flex h-11 items-center border-b-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors',
                  active
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
