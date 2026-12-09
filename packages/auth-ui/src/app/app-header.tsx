'use client';

import { useMe, useSignOut } from '@recruit/auth-client/react';
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
  Wordmark,
} from '@recruit/ui';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { initials } from '../lib/format';
import { NotificationBell } from './notification-bell';

export interface NavItem {
  href: string;
  label: string;
  /** Hide unless true (e.g. result of useCan). Cosmetic only; the API enforces access. */
  visible?: boolean;
}

/** Top bar for signed-in pages: brand, primary navigation and the user menu. */
export function AppHeader({
  product,
  nav,
  securityHref,
  signInHref,
}: {
  product: string;
  nav: NavItem[];
  securityHref: string;
  signInHref: string;
}) {
  const me = useMe();
  const pathname = usePathname();
  const router = useRouter();
  const signOut = useSignOut(() => router.replace(signInHref));
  const user = me.data?.user;
  const items = nav.filter((item) => item.visible !== false);

  return (
    <header className="sticky top-0 z-40 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/85">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="rounded-md" aria-label="Home">
          <Wordmark
            product={product}
            className="[&>span:nth-child(2)]:hidden sm:[&>span:nth-child(2)]:inline"
          />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
          {items.map((item) => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                  active && 'bg-muted text-foreground',
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          {user ? <NotificationBell /> : null}
          {me.isPending ? (
            <Skeleton className="h-10 w-40" />
          ) : user ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg py-1 pr-2 pl-1 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                aria-label={`Account menu for ${user.fullName ?? user.email ?? 'you'}`}
              >
                <span className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                  {initials(user.fullName, user.email ?? user.phone)}
                </span>
                <span className="hidden max-w-40 flex-col sm:flex">
                  <span className="truncate text-sm font-semibold">
                    {user.fullName ?? user.email ?? user.phone}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {(me.data?.roles ?? []).map((role) => role.name).join(', ')}
                  </span>
                </span>
                <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>
                  <span className="block font-semibold">{user.fullName ?? 'Your account'}</span>
                  <span className="block truncate text-muted-foreground">
                    {user.email ?? user.phone}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {items.map((item) => (
                  <DropdownMenuItem key={item.href} asChild className="md:hidden">
                    <Link href={item.href}>{item.label}</Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuItem asChild>
                  <Link href={securityHref}>
                    <ShieldCheck aria-hidden /> Account security
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => signOut.mutate()} disabled={signOut.isPending}>
                  <LogOut aria-hidden /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
    </header>
  );
}

/** Page title row used at the top of signed-in pages. */
export function PageHeading({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-8 grid gap-1.5">
      <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-[1.75rem]">{title}</h1>
      {description ? (
        <p className="max-w-2xl text-[15px] text-muted-foreground">{description}</p>
      ) : null}
    </div>
  );
}
