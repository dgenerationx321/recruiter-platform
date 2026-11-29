import { type NextRequest, NextResponse } from 'next/server';

const PUBLIC_PATHS = ['/login', '/forgot-password', '/reset-password', '/accept-invite'];

/**
 * Sends visitors without a session cookie to sign in before rendering a protected page.
 * Convenience only: every API call is still authenticated and authorised by the API.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // Public assets (e.g. /logo.svg) never need a session.
  if (/\.[a-z0-9]+$/i.test(pathname)) return NextResponse.next();
  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }
  const hasSession = request.cookies.has('rp_rt') || request.cookies.has('rp_at');
  if (hasSession) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Next's documented negative-lookahead form: everything except API routes and Next internals.
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};
