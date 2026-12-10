/**
 * FR-PLT-08: two-way calendar sync with Google Calendar and Microsoft Outlook (Graph). Plain
 * HTTPS calls with an injectable `fetch`, so the API (OAuth, free/busy) and the worker (events)
 * share them and tests can point them at a fake server.
 */

export const CALENDAR_PROVIDERS = ['google', 'microsoft'] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

export interface CalendarOAuthConfig {
  clientId: string;
  clientSecret: string;
  /** Our callback, registered with the provider. */
  redirectUri: string;
}

export interface CalendarEndpoints {
  authorize: string;
  token: string;
  api: string;
}

export const DEFAULT_ENDPOINTS: Record<CalendarProvider, CalendarEndpoints> = {
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    api: 'https://www.googleapis.com',
  },
  microsoft: {
    authorize: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    api: 'https://graph.microsoft.com',
  },
};

/** Least access: events on the person's own calendar, and free/busy. */
export const CALENDAR_SCOPES: Record<CalendarProvider, string> = {
  google:
    'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.freebusy',
  microsoft: 'openid email offline_access Calendars.ReadWrite',
};

export interface CalendarTokens {
  accessToken: string;
  /** Absent when the provider kept the old one. */
  refreshToken: string | null;
  expiresAt: Date;
  /** The account's email, when the provider returned an id token. */
  accountEmail: string | null;
}

export interface CalendarEventInput {
  title: string;
  description: string;
  start: Date;
  end: Date;
  location: string | null;
  /** IANA time zone the event is shown in. */
  timeZone: string;
}

export interface BusyInterval {
  start: Date;
  end: Date;
}

export class CalendarProviderError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    /** The grant was revoked or expired: the person must connect again. */
    readonly reconnect: boolean,
  ) {
    super(message);
    this.name = 'CalendarProviderError';
  }
}

type Fetch = typeof fetch;

const TIMEOUT_MS = 8_000;

/** The email inside an OpenID id token; only read, never trusted for access. */
export function idTokenEmail(idToken: string | undefined): string | null {
  const payload = idToken?.split('.')[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as {
      email?: string;
      preferred_username?: string;
    };
    return claims.email ?? claims.preferred_username ?? null;
  } catch {
    return null;
  }
}

export class CalendarClient {
  private readonly endpoints: CalendarEndpoints;

  constructor(
    readonly provider: CalendarProvider,
    private readonly config: CalendarOAuthConfig,
    endpoints?: Partial<CalendarEndpoints>,
    private readonly fetchFn: Fetch = fetch,
  ) {
    this.endpoints = { ...DEFAULT_ENDPOINTS[provider], ...endpoints };
  }

  /** Where to send the person to grant access. `state` ties the answer to them. */
  authorizeUrl(state: string): string {
    const url = new URL(this.endpoints.authorize);
    url.search = new URLSearchParams({
      client_id: this.config.clientId,
      redirect_uri: this.config.redirectUri,
      response_type: 'code',
      scope: CALENDAR_SCOPES[this.provider],
      state,
      ...(this.provider === 'google'
        ? { access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true' }
        : { prompt: 'select_account' }),
    }).toString();
    return url.toString();
  }

  exchangeCode(code: string): Promise<CalendarTokens> {
    return this.token({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.config.redirectUri,
    });
  }

  refresh(refreshToken: string): Promise<CalendarTokens> {
    return this.token({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      ...(this.provider === 'microsoft' ? { scope: CALENDAR_SCOPES.microsoft } : {}),
    });
  }

  /** Creates the event, or replaces it when `externalId` is given; returns its id. */
  async upsertEvent(
    accessToken: string,
    event: CalendarEventInput,
    externalId: string | null,
  ): Promise<string> {
    if (this.provider === 'google') {
      const body = {
        summary: event.title,
        description: event.description,
        location: event.location ?? undefined,
        start: { dateTime: event.start.toISOString(), timeZone: event.timeZone },
        end: { dateTime: event.end.toISOString(), timeZone: event.timeZone },
        reminders: { useDefault: true },
      };
      const base = `${this.endpoints.api}/calendar/v3/calendars/primary/events`;
      const res = await this.call(
        externalId ? `${base}/${encodeURIComponent(externalId)}` : base,
        externalId ? 'PUT' : 'POST',
        accessToken,
        body,
      );
      return String((res as { id: string }).id);
    }
    const body = {
      subject: event.title,
      body: { contentType: 'text', content: event.description },
      start: { dateTime: event.start.toISOString().slice(0, 19), timeZone: 'UTC' },
      end: { dateTime: event.end.toISOString().slice(0, 19), timeZone: 'UTC' },
      ...(event.location ? { location: { displayName: event.location } } : {}),
    };
    const base = `${this.endpoints.api}/v1.0/me/events`;
    const res = await this.call(
      externalId ? `${base}/${encodeURIComponent(externalId)}` : base,
      externalId ? 'PATCH' : 'POST',
      accessToken,
      body,
    );
    return String((res as { id: string }).id);
  }

  /** Removes the event; one already gone counts as removed. */
  async deleteEvent(accessToken: string, externalId: string): Promise<void> {
    const url =
      this.provider === 'google'
        ? `${this.endpoints.api}/calendar/v3/calendars/primary/events/${encodeURIComponent(externalId)}`
        : `${this.endpoints.api}/v1.0/me/events/${encodeURIComponent(externalId)}`;
    try {
      await this.call(url, 'DELETE', accessToken);
    } catch (error) {
      if (
        error instanceof CalendarProviderError &&
        (error.status === 404 || error.status === 410)
      ) {
        return;
      }
      throw error;
    }
  }

  /** Busy times on the person's main calendar between two instants. */
  async busy(
    accessToken: string,
    from: Date,
    to: Date,
    email: string | null,
  ): Promise<BusyInterval[]> {
    if (this.provider === 'google') {
      const res = (await this.call(
        `${this.endpoints.api}/calendar/v3/freeBusy`,
        'POST',
        accessToken,
        {
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          items: [{ id: 'primary' }],
        },
      )) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
      const cal = res.calendars?.primary ?? Object.values(res.calendars ?? {})[0];
      return (cal?.busy ?? []).map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
    }
    const res = (await this.call(
      `${this.endpoints.api}/v1.0/me/calendar/getSchedule`,
      'POST',
      accessToken,
      {
        schedules: [email ?? 'me'],
        startTime: { dateTime: from.toISOString().slice(0, 19), timeZone: 'UTC' },
        endTime: { dateTime: to.toISOString().slice(0, 19), timeZone: 'UTC' },
        availabilityViewInterval: 30,
      },
    )) as {
      value?: {
        scheduleItems?: {
          status: string;
          start: { dateTime: string };
          end: { dateTime: string };
        }[];
      }[];
    };
    return (res.value?.[0]?.scheduleItems ?? [])
      .filter((i) => i.status !== 'free')
      .map((i) => ({
        start: new Date(`${i.start.dateTime}Z`),
        end: new Date(`${i.end.dateTime}Z`),
      }));
  }

  private async token(params: Record<string, string>): Promise<CalendarTokens> {
    const res = await this.fetchFn(this.endpoints.token, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        ...params,
      }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const json = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      id_token?: string;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !json.access_token) {
      throw new CalendarProviderError(
        json.error_description ?? json.error ?? `Token request failed (${res.status})`,
        res.status,
        json.error === 'invalid_grant',
      );
    }
    return {
      accessToken: json.access_token,
      refreshToken: json.refresh_token ?? null,
      expiresAt: new Date(Date.now() + (json.expires_in ?? 3600) * 1000),
      accountEmail: idTokenEmail(json.id_token),
    };
  }

  private async call(
    url: string,
    method: string,
    accessToken: string,
    body?: unknown,
  ): Promise<unknown> {
    const res = await this.fetchFn(url, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 204) return {};
    const json = (await res.json().catch(() => ({}))) as { error?: unknown };
    if (!res.ok) {
      const err = json.error as { message?: string } | string | undefined;
      throw new CalendarProviderError(
        (typeof err === 'string' ? err : err?.message) ?? `Calendar request failed (${res.status})`,
        res.status,
        res.status === 401,
      );
    }
    return json;
  }
}
