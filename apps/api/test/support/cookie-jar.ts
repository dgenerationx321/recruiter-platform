import type { Response, Test } from 'supertest';

/**
 * Minimal browser stand-in for e2e tests: keeps cookies from Set-Cookie (ignoring Path/Secure,
 * which supertest's own agent would enforce over plain HTTP) and sends the CSRF header the way
 * the portals will.
 */
export class CookieJar {
  private readonly cookies = new Map<string, string>();

  store(res: Response): this {
    const header = res.headers['set-cookie'] as unknown as string[] | string | undefined;
    const list = Array.isArray(header) ? header : header ? [header] : [];
    for (const raw of list) {
      const [pair = '', ...attributes] = raw.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = decodeURIComponent(pair.slice(eq + 1).trim());
      const expired = attributes.some((a) => {
        const attr = a.trim().toLowerCase();
        return (
          attr === 'max-age=0' ||
          (attr.startsWith('expires=') && new Date(attr.slice(8)) < new Date())
        );
      });
      if (expired || value === '') this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return this;
  }

  get(name: string): string | undefined {
    return this.cookies.get(name);
  }

  has(name: string): boolean {
    return this.cookies.has(name);
  }

  /** Attaches cookies; `csrf: false` simulates a cross-site request without the header. */
  apply(req: Test, options: { csrf?: boolean } = {}): Test {
    if (this.cookies.size > 0) {
      req.set(
        'Cookie',
        [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; '),
      );
    }
    const csrf = this.cookies.get('rp_csrf');
    if (csrf && options.csrf !== false) req.set('x-csrf-token', csrf);
    return req;
  }

  clone(): CookieJar {
    const copy = new CookieJar();
    for (const [k, v] of this.cookies) copy.cookies.set(k, v);
    return copy;
  }
}
