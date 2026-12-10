import { randomBytes } from 'node:crypto';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type BusyPerson,
  type BusyQuery,
  CALENDAR_SYNC_PROVIDERS,
  type CalendarConnectionItem,
  type CalendarSyncProvider,
  CommonErrorCode,
  newId,
} from '@recruit/contracts';
import {
  AppError,
  type CalendarClient,
  CalendarProviderError,
  InjectEnv,
  RequestContext,
  type SecretBox,
} from '@recruit/server-core';
import type Redis from 'ioredis';
import type { ApiEnv } from '../../../config/env';
import { OutboxService } from '../../../infra/outbox.service';
import { PrismaService } from '../../../infra/prisma.service';
import { REDIS, SECRET_BOX } from '../../../infra/tokens';
import { AuditService } from '../../activity-audit';
import { CalendarClients } from './calendar-clients.service';

const STATE_TTL_SECONDS = 600;
const stateKey = (state: string) => `cal_oauth:${state}`;

type ConnectionRow = Awaited<
  ReturnType<PrismaService['client']['calendarConnection']['findFirst']>
>;

/**
 * FR-PLT-08: people connect their own Google or Microsoft calendar. Our interviews are then
 * written to it (by the worker) and their busy times help pick slots. Tokens are encrypted at
 * rest; nobody but the worker and the free/busy lookup reads them.
 */
@Injectable()
export class CalendarConnectionsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: CalendarClients,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
    @Inject(REDIS) private readonly redis: Redis,
    @InjectEnv() private readonly env: ApiEnv,
  ) {}

  async list(): Promise<CalendarConnectionItem[]> {
    const { userId } = RequestContext.requireActor();
    const rows = await this.prisma.client.calendarConnection.findMany({ where: { userId } });
    return CALENDAR_SYNC_PROVIDERS.map((provider) => {
      const row = rows.find((r) => r.provider === provider);
      return {
        provider,
        configured: this.clients.get(provider) !== undefined,
        connection: row
          ? {
              accountEmail: row.accountEmail,
              status: row.status as 'active' | 'needs_reconnect',
              lastError: row.lastError,
              lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
              connectedAt: row.createdAt.toISOString(),
            }
          : null,
      };
    });
  }

  /** The provider's consent page; the answer comes back to `callback`. */
  async start(provider: CalendarSyncProvider, returnTo: string): Promise<{ authUrl: string }> {
    const { userId } = RequestContext.requireActor();
    const client = this.require(provider);
    this.checkReturn(returnTo);
    const state = randomBytes(24).toString('base64url');
    await this.redis.set(
      stateKey(state),
      JSON.stringify({ userId, provider, returnTo }),
      'EX',
      STATE_TTL_SECONDS,
    );
    return { authUrl: client.authorizeUrl(state) };
  }

  /** The provider sends the person back here; we store the grant and send them home. */
  async callback(
    provider: CalendarSyncProvider,
    query: { code?: string; state?: string; error?: string },
  ): Promise<string> {
    const raw = query.state ? await this.redis.getdel(stateKey(query.state)) : null;
    if (!raw) {
      throw new AppError(CommonErrorCode.BAD_REQUEST, 'This link has expired. Connect again.', {
        status: HttpStatus.BAD_REQUEST,
      });
    }
    const saved = JSON.parse(raw) as { userId: string; provider: string; returnTo: string };
    const back = (result: string) => {
      const url = new URL(saved.returnTo);
      url.searchParams.set('calendar', result);
      return url.toString();
    };
    if (saved.provider !== provider) return back('error');
    if (query.error || !query.code) return back('cancelled');
    const client = this.require(provider);
    let tokens;
    try {
      tokens = await client.exchangeCode(query.code);
    } catch {
      return back('error');
    }
    const existing = await this.prisma.client.calendarConnection.findUnique({
      where: { userId_provider: { userId: saved.userId, provider } },
    });
    const refresh = tokens.refreshToken
      ? this.secretBox.encrypt(tokens.refreshToken)
      : existing?.refreshTokenEnc;
    if (!refresh) return back('error');
    const id = existing?.id ?? newId();
    await this.prisma.client.$transaction(async (tx) => {
      await tx.calendarConnection.upsert({
        where: { userId_provider: { userId: saved.userId, provider } },
        create: {
          id,
          userId: saved.userId,
          provider,
          accountEmail: tokens.accountEmail,
          refreshTokenEnc: refresh,
          accessTokenEnc: this.secretBox.encrypt(tokens.accessToken),
          accessExpiresAt: tokens.expiresAt,
        },
        update: {
          accountEmail: tokens.accountEmail ?? existing?.accountEmail ?? null,
          refreshTokenEnc: refresh,
          accessTokenEnc: this.secretBox.encrypt(tokens.accessToken),
          accessExpiresAt: tokens.expiresAt,
          status: 'active',
          lastError: null,
        },
      });
      await this.audit.record(
        {
          action: 'calendar.connection.connected',
          entityType: 'user',
          entityId: saved.userId,
          actorId: saved.userId,
          after: { provider, accountEmail: tokens.accountEmail },
        },
        tx,
      );
      // Put the person's upcoming interviews on the new calendar.
      await this.outbox.enqueue(tx, {
        type: 'calendar.connected',
        aggregateType: 'calendar_connection',
        aggregateId: id,
        payload: { v: 1, connectionId: id },
      });
    });
    return back('connected');
  }

  async disconnect(provider: CalendarSyncProvider): Promise<void> {
    const { userId } = RequestContext.requireActor();
    const row = await this.prisma.client.calendarConnection.findUnique({
      where: { userId_provider: { userId, provider } },
    });
    if (!row) return;
    await this.prisma.client.$transaction(async (tx) => {
      // Events already written stay on the person's calendar; we just stop syncing.
      await tx.calendarConnection.delete({ where: { id: row.id } });
      await this.audit.record(
        {
          action: 'calendar.connection.disconnected',
          entityType: 'user',
          entityId: userId,
          before: { provider, accountEmail: row.accountEmail },
        },
        tx,
      );
    });
  }

  /**
   * Busy times of the panel, for picking interview slots. Only busy blocks, never event
   * details. Our team may look up anyone; a client only people in its own organization.
   */
  async busy(query: BusyQuery): Promise<BusyPerson[]> {
    // The controller requires interviews.interview.manage.
    const actor = RequestContext.requireActor();
    const allowed = new Set(
      (
        await this.prisma.client.user.findMany({
          where: {
            id: { in: query.userIds },
            ...(actor.userType === 'internal' ? {} : { orgId: actor.orgId ?? '__none__' }),
          },
          select: { id: true },
        })
      ).map((u) => u.id),
    );
    const rows = await this.prisma.client.calendarConnection.findMany({
      where: { userId: { in: [...allowed] }, status: 'active' },
    });
    const from = new Date(query.from);
    const to = new Date(query.to);
    return Promise.all(
      query.userIds.map(async (userId): Promise<BusyPerson> => {
        const conns = rows.filter((r) => r.userId === userId);
        if (!allowed.has(userId) || conns.length === 0)
          return { userId, connected: false, busy: [] };
        const busy: { start: string; end: string }[] = [];
        let connected = false;
        for (const conn of conns) {
          const client = this.clients.get(conn.provider as CalendarSyncProvider);
          if (!client) continue;
          try {
            const token = await this.accessToken(conn, client);
            const blocks = await client.busy(token, from, to, conn.accountEmail);
            busy.push(
              ...blocks.map((b) => ({ start: b.start.toISOString(), end: b.end.toISOString() })),
            );
            connected = true;
          } catch (error) {
            await this.markFailed(conn.id, error);
          }
        }
        busy.sort((a, b) => a.start.localeCompare(b.start));
        return { userId, connected, busy };
      }),
    );
  }

  private async accessToken(conn: NonNullable<ConnectionRow>, client: CalendarClient) {
    if (
      conn.accessTokenEnc &&
      conn.accessExpiresAt &&
      conn.accessExpiresAt.getTime() > Date.now() + 60_000
    ) {
      return this.secretBox.decrypt(conn.accessTokenEnc);
    }
    const tokens = await client.refresh(this.secretBox.decrypt(conn.refreshTokenEnc));
    await this.prisma.client.calendarConnection.update({
      where: { id: conn.id },
      data: {
        accessTokenEnc: this.secretBox.encrypt(tokens.accessToken),
        accessExpiresAt: tokens.expiresAt,
        ...(tokens.refreshToken
          ? { refreshTokenEnc: this.secretBox.encrypt(tokens.refreshToken) }
          : {}),
      },
    });
    return tokens.accessToken;
  }

  private async markFailed(id: string, error: unknown): Promise<void> {
    const reconnect = error instanceof CalendarProviderError && error.reconnect;
    await this.prisma.client.calendarConnection.update({
      where: { id },
      data: {
        lastError: (error instanceof Error ? error.message : 'Calendar request failed').slice(
          0,
          500,
        ),
        ...(reconnect ? { status: 'needs_reconnect' } : {}),
      },
    });
  }

  private require(provider: CalendarSyncProvider): CalendarClient {
    const client = this.clients.get(provider);
    if (!client) {
      throw new AppError(
        'CALENDAR_NOT_CONFIGURED',
        'This calendar is not set up on this site yet',
        {
          status: HttpStatus.CONFLICT,
        },
      );
    }
    return client;
  }

  /** Only back to one of our own portals, never an outside site (open redirect). */
  private checkReturn(returnTo: string): void {
    const origin = new URL(returnTo).origin;
    const allowed = this.env.CORS_ORIGINS;
    const ok = allowed.length > 0 ? allowed.includes(origin) : this.env.NODE_ENV !== 'production';
    if (!ok) {
      throw new AppError(CommonErrorCode.BAD_REQUEST, 'Unknown return address', {
        status: HttpStatus.BAD_REQUEST,
      });
    }
  }
}
