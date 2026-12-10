import { Injectable } from '@nestjs/common';
import type { CalendarSyncProvider } from '@recruit/contracts';
import { CalendarClient, InjectEnv } from '@recruit/server-core';
import type { ApiEnv } from '../../../config/env';

export const CALLBACK_PATH = '/public/calendar-oauth';

/** One client per provider whose app credentials are set (FR-PLT-08). */
@Injectable()
export class CalendarClients {
  private readonly clients = new Map<CalendarSyncProvider, CalendarClient>();

  constructor(@InjectEnv() env: ApiEnv) {
    const base = env.CALENDAR_OAUTH_REDIRECT_BASE;
    if (!base) return;
    const redirect = (p: CalendarSyncProvider) =>
      new URL(`${CALLBACK_PATH}/${p}/callback`, base).toString();
    if (env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET) {
      this.clients.set(
        'google',
        new CalendarClient(
          'google',
          {
            clientId: env.GOOGLE_CALENDAR_CLIENT_ID,
            clientSecret: env.GOOGLE_CALENDAR_CLIENT_SECRET,
            redirectUri: redirect('google'),
          },
          {
            ...(env.GOOGLE_CALENDAR_API_URL ? { api: env.GOOGLE_CALENDAR_API_URL } : {}),
            ...(env.GOOGLE_OAUTH_TOKEN_URL ? { token: env.GOOGLE_OAUTH_TOKEN_URL } : {}),
          },
        ),
      );
    }
    if (env.MICROSOFT_CALENDAR_CLIENT_ID && env.MICROSOFT_CALENDAR_CLIENT_SECRET) {
      this.clients.set(
        'microsoft',
        new CalendarClient('microsoft', {
          clientId: env.MICROSOFT_CALENDAR_CLIENT_ID,
          clientSecret: env.MICROSOFT_CALENDAR_CLIENT_SECRET,
          redirectUri: redirect('microsoft'),
        }),
      );
    }
  }

  get(provider: CalendarSyncProvider): CalendarClient | undefined {
    return this.clients.get(provider);
  }
}
