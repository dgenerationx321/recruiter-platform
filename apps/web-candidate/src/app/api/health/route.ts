import type { WebHealthResponse } from '@recruit/contracts';

export const dynamic = 'force-dynamic';

/** Liveness for the load balancer and uptime checks (NFR Availability). */
export function GET(): Response {
  const body: WebHealthResponse = {
    status: 'ok',
    service: 'web-candidate',
    time: new Date().toISOString(),
  };
  return Response.json(body, { headers: { 'Cache-Control': 'no-store' } });
}
