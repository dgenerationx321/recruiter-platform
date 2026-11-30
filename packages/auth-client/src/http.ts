import type { ErrorResponse } from '@recruit/contracts';

const CSRF_COOKIE = 'rp_csrf';
const CSRF_HEADER = 'X-CSRF-Token';
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** How long to wait after another tab won a refresh race, before retrying with its cookies. */
const REFRESH_RACE_DELAY_MS = 250;

/** A failed API call in the platform's error envelope (docs/lld-api.md §12.1). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Seconds to wait, for rate-limit and lockout errors. */
  get retryAfterSeconds(): number | undefined {
    const value = this.details?.retryAfterSeconds;
    return typeof value === 'number' ? value : undefined;
  }
}

export interface HttpOptions {
  /** API origin, e.g. https://api.talentbridge.in */
  baseUrl: string;
  /** Called once when the session cannot be refreshed (show the sign-in page). */
  onSessionExpired?: () => void;
  fetchImpl?: typeof fetch;
  /** Reads a cookie visible to the page; defaults to document.cookie. */
  readCookie?: (name: string) => string | undefined;
}

export interface RequestOptions {
  /** Set false for sign-in endpoints: a 401 there is a wrong password, not an expired session. */
  refreshOnUnauthorized?: boolean;
  query?: Record<string, string | number | undefined>;
  signal?: AbortSignal;
}

function browserCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

async function toApiError(res: Response): Promise<ApiError> {
  const requestId = res.headers.get('x-request-id') ?? undefined;
  try {
    const body = (await res.json()) as Partial<ErrorResponse>;
    if (body.error) {
      return new ApiError(
        res.status,
        body.error.code,
        body.error.message,
        body.error.details,
        body.error.requestId ?? requestId,
      );
    }
  } catch {
    // not JSON: fall through
  }
  return new ApiError(
    res.status,
    'HTTP_ERROR',
    `Request failed (${res.status})`,
    undefined,
    requestId,
  );
}

/**
 * Thin fetch wrapper for the API: sends cookies, adds the CSRF header on state-changing calls,
 * and on a 401 refreshes the session once (shared by all concurrent requests) and retries.
 */
export class Http {
  private refreshing: Promise<boolean> | null = null;
  private readonly fetchImpl: typeof fetch;
  private readonly readCookie: (name: string) => string | undefined;

  constructor(private readonly options: HttpOptions) {
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.readCookie = options.readCookie ?? browserCookie;
  }

  async request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    let res = await this.send(method, path, body, options);
    // The readable CSRF cookie lives exactly as long as the session; without it the visitor is
    // simply signed out, so there is nothing to refresh and no "session expired" to report.
    if (res.status === 401 && options.refreshOnUnauthorized !== false && this.hasSession()) {
      if (await this.refresh()) {
        res = await this.send(method, path, body, options);
      }
      if (res.status === 401) this.options.onSessionExpired?.();
    }
    if (!res.ok) throw await toApiError(res);
    // 202/204 and other empty bodies resolve to undefined.
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** A file response (e.g. a template) as a Blob, with the same session handling. */
  async download(path: string, options: RequestOptions = {}): Promise<Blob> {
    let res = await this.send('GET', path, undefined, options);
    if (res.status === 401 && this.hasSession() && (await this.refresh())) {
      res = await this.send('GET', path, undefined, options);
    }
    if (!res.ok) throw await toApiError(res);
    return res.blob();
  }

  /** Whether this browser holds a session (signed in now or until recently). */
  hasSession(): boolean {
    return Boolean(this.readCookie(CSRF_COOKIE));
  }

  /** One refresh at a time; concurrent 401s wait for the same attempt. */
  refresh(): Promise<boolean> {
    this.refreshing ??= (async () => {
      try {
        const res = await this.send('POST', '/auth/refresh', undefined, {});
        if (res.ok) return true;
        if (res.status === 409) {
          // Another tab rotated the token a moment ago; its new cookies are already ours.
          await new Promise((resolve) => setTimeout(resolve, REFRESH_RACE_DELAY_MS));
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        queueMicrotask(() => {
          this.refreshing = null;
        });
      }
    })();
    return this.refreshing;
  }

  private send(method: string, path: string, body: unknown, options: RequestOptions) {
    const url = new URL(path, this.options.baseUrl);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
    }
    const headers: Record<string, string> = { Accept: 'application/json' };
    // Multipart uploads: the browser sets the Content-Type with its boundary.
    const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    if (UNSAFE.has(method)) {
      const csrf = this.readCookie(CSRF_COOKIE);
      if (csrf) headers[CSRF_HEADER] = csrf;
    }
    return this.fetchImpl(url, {
      method,
      headers,
      credentials: 'include',
      ...(body !== undefined ? { body: isForm ? body : JSON.stringify(body) } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  }
}
