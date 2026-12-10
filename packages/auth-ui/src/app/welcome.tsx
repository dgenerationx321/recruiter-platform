'use client';

import { useMe } from '@recruit/auth-client/react';
import { Badge, Card, Skeleton } from '@recruit/ui';
import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

function greeting(now: Date): string {
  const hour = Number(
    new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: 'Asia/Kolkata',
    }).format(now),
  );
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export interface WelcomeLink {
  href: string;
  title: string;
  description: string;
  icon: ReactNode;
  visible?: boolean;
}

/**
 * The portal's home: a greeting, the person's dashboard (`children`) and quick links. The
 * "coming next" note shows only while a portal has no dashboard yet.
 */
export function Welcome({
  links,
  comingNext,
  children,
}: {
  links: WelcomeLink[];
  comingNext?: string;
  children?: ReactNode;
}) {
  const me = useMe();
  const name = me.data?.user.fullName?.split(' ')[0];

  return (
    <div className="grid gap-10">
      <div className="grid gap-2">
        {me.isPending ? (
          <Skeleton className="h-9 w-72" />
        ) : (
          <h1 className="text-[1.75rem] font-semibold tracking-[-0.02em] sm:text-[2rem]">
            {greeting(new Date())}
            {name ? `, ${name}` : ''}
          </h1>
        )}
        <div className="flex flex-wrap items-center gap-2 text-[15px] text-muted-foreground">
          {me.data?.roles.map((role) => (
            <Badge key={role.key} tone="brand">
              {role.name}
            </Badge>
          ))}
          <span>Signed in securely with two-step verification.</span>
        </div>
      </div>

      {children}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links
          .filter((link) => link.visible !== false)
          .map((link) => (
            <Link key={link.href} href={link.href} className="group rounded-xl">
              <Card className="flex h-full flex-col gap-4 p-5 transition-[border-color,box-shadow] duration-150 group-hover:border-primary/40 group-hover:shadow-pop">
                <div className="flex items-start justify-between">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary-soft text-primary [&_svg]:size-5">
                    {link.icon}
                  </span>
                  <ArrowUpRight
                    className="size-4 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                    aria-hidden
                  />
                </div>
                <div className="grid gap-1">
                  <p className="font-semibold">{link.title}</p>
                  <p className="text-sm text-muted-foreground">{link.description}</p>
                </div>
              </Card>
            </Link>
          ))}
      </div>

      {comingNext ? (
        <div className="rounded-xl border border-dashed bg-subtle px-5 py-6 sm:px-6">
          <p className="text-sm font-semibold">Coming next</p>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{comingNext}</p>
        </div>
      ) : null}
    </div>
  );
}
