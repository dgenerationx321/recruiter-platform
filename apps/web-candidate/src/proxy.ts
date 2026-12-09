import { type NextRequest, NextResponse } from 'next/server';

/**
 * The job board is public; only the candidate's own pages need a session. Convenience only:
 * the API authenticates every call.
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has('rp_rt') || request.cookies.has('rp_at');
  if (hasSession) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/login';
  url.search = `?next=${encodeURIComponent(request.nextUrl.pathname)}`;
  return NextResponse.redirect(url);
}

export const config = { matcher: ['/account/:path*', '/jobs/:slug/apply'] };
