import { Injectable } from '@nestjs/common';
import type { CalendarSyncProvider } from '@recruit/contracts';
import { CalendarClient, InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';

/** Provider clients for refreshing tokens and writing events; no redirect is needed here. */
@Injectable()
export class WorkerCalendarClients {
  private readonly clients = new Map<CalendarSyncProvider, CalendarClient>();

  constructor(@InjectEnv() env: WorkerEnv) {
    if (env.GOOGLE_CALENDAR_CLIENT_ID && env.GOOGLE_CALENDAR_CLIENT_SECRET) {
      this.clients.set(
        'google',
        new CalendarClient(
          'google',
          {
            clientId: env.GOOGLE_CALENDAR_CLIENT_ID,
            clientSecret: env.GOOGLE_CALENDAR_CLIENT_SECRET,
            redirectUri: '',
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
          redirectUri: '',
        }),
      );
    }
  }

  get(provider: CalendarSyncProvider): CalendarClient | undefined {
    return this.clients.get(provider);
  }
}
