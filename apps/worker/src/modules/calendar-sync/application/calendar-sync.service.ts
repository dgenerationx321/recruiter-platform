import { Inject, Injectable, Logger } from '@nestjs/common';
import type { CalendarSyncProvider } from '@recruit/contracts';
import { type CalendarClient, CalendarProviderError, type SecretBox } from '@recruit/server-core';
import { PrismaService, SECRET_BOX } from '../../../infra/infra.module';
import { interviewEvent } from '../domain/interview-event';
import { WorkerCalendarClients } from './worker-calendar-clients.service';

type Connection = NonNullable<
  Awaited<ReturnType<PrismaService['client']['calendarConnection']['findUnique']>>
>;

export type CalendarSyncOutcome = 'synced' | 'skipped';

/**
 * FR-PLT-08: keeps interviews on the connected calendars of the people on the panel. A
 * scheduled or moved round is written (or updated) there; a cancelled one, or a person taken
 * off the panel, is removed. One failing calendar never stops the others.
 */
@Injectable()
export class CalendarSyncService {
  private readonly logger = new Logger(CalendarSyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clients: WorkerCalendarClients,
    @Inject(SECRET_BOX) private readonly secretBox: SecretBox,
  ) {}

  async interviewChanged(interviewId: string): Promise<CalendarSyncOutcome> {
    const db = this.prisma.client;
    const interview = await db.interview.findUnique({
      where: { id: interviewId },
      include: { participants: { select: { userId: true } } },
    });
    const links = await db.calendarEventLink.findMany({
      where: { interviewId },
      include: { connection: true },
    });
    const live =
      interview?.status === 'scheduled' && interview.scheduledStart && interview.scheduledEnd;
    const people = new Set(live ? interview.participants.map((p) => p.userId) : []);
    // Off the panel, cancelled or no longer at a fixed time: take it off their calendars.
    for (const link of links.filter((l) => !people.has(l.connection.userId))) {
      await this.withConnection(link.connection, async (client, token) => {
        await client.deleteEvent(token, link.externalId);
        await db.calendarEventLink.delete({ where: { id: link.id } });
      });
    }
    if (!live || people.size === 0) return links.length > 0 ? 'synced' : 'skipped';
    const connections = await db.calendarConnection.findMany({
      where: { userId: { in: [...people] }, status: 'active' },
    });
    if (connections.length === 0) return 'skipped';
    const event = await this.eventFor(interview.id);
    if (!event) return 'skipped';
    for (const conn of connections) {
      await this.write(
        conn,
        interview.id,
        event,
        links.find((l) => l.connectionId === conn.id),
      );
    }
    return 'synced';
  }

  /** A new connection gets the person's upcoming interviews. */
  async connected(connectionId: string): Promise<CalendarSyncOutcome> {
    const db = this.prisma.client;
    const conn = await db.calendarConnection.findUnique({ where: { id: connectionId } });
    if (!conn) return 'skipped';
    const upcoming = await db.interview.findMany({
      where: {
        status: 'scheduled',
        scheduledStart: { gt: new Date() },
        participants: { some: { userId: conn.userId } },
      },
      select: { id: true },
      take: 50,
    });
    for (const { id } of upcoming) {
      const event = await this.eventFor(id);
      const link = await db.calendarEventLink.findUnique({
        where: { connectionId_interviewId: { connectionId: conn.id, interviewId: id } },
      });
      if (event) await this.write(conn, id, event, link ?? undefined);
    }
    return upcoming.length > 0 ? 'synced' : 'skipped';
  }

  private async write(
    conn: Connection,
    interviewId: string,
    event: ReturnType<typeof interviewEvent>,
    link: { id: bigint; externalId: string } | undefined,
  ): Promise<void> {
    await this.withConnection(conn, async (client, token) => {
      const externalId = await client.upsertEvent(token, event, link?.externalId ?? null);
      await this.prisma.client.calendarEventLink.upsert({
        where: { connectionId_interviewId: { connectionId: conn.id, interviewId } },
        create: { connectionId: conn.id, interviewId, externalId },
        update: { externalId },
      });
    });
  }

  private async eventFor(interviewId: string) {
    const db = this.prisma.client;
    const i = await db.interview.findUnique({ where: { id: interviewId } });
    if (!i?.scheduledStart || !i.scheduledEnd) return null;
    const [job, candidate] = await Promise.all([
      db.job.findUnique({ where: { id: i.jobId }, select: { title: true } }),
      db.candidate.findUnique({ where: { id: i.candidateId }, select: { fullName: true } }),
    ]);
    return interviewEvent({
      roundNo: i.roundNo,
      title: i.title,
      mode: i.mode,
      start: i.scheduledStart,
      end: i.scheduledEnd,
      meetingLink: i.meetingLink,
      location: i.location,
      notes: i.notes,
      candidateName: candidate?.fullName ?? null,
      jobTitle: job?.title ?? 'a job',
    });
  }

  /** Runs `fn` with a fresh access token, recording failures on the connection. */
  private async withConnection(
    conn: Connection,
    fn: (client: CalendarClient, token: string) => Promise<void>,
  ): Promise<void> {
    const client = this.clients.get(conn.provider as CalendarSyncProvider);
    if (!client) return;
    const db = this.prisma.client;
    try {
      let token: string;
      if (
        conn.accessTokenEnc &&
        conn.accessExpiresAt &&
        conn.accessExpiresAt.getTime() > Date.now() + 60_000
      ) {
        token = this.secretBox.decrypt(conn.accessTokenEnc);
      } else {
        const fresh = await client.refresh(this.secretBox.decrypt(conn.refreshTokenEnc));
        token = fresh.accessToken;
        await db.calendarConnection.update({
          where: { id: conn.id },
          data: {
            accessTokenEnc: this.secretBox.encrypt(fresh.accessToken),
            accessExpiresAt: fresh.expiresAt,
            ...(fresh.refreshToken
              ? { refreshTokenEnc: this.secretBox.encrypt(fresh.refreshToken) }
              : {}),
          },
        });
      }
      await fn(client, token);
      await db.calendarConnection.update({
        where: { id: conn.id },
        data: { lastSyncedAt: new Date(), lastError: null },
      });
    } catch (error) {
      const reconnect = error instanceof CalendarProviderError && error.reconnect;
      this.logger.warn({ connectionId: conn.id, err: error }, 'Calendar sync failed');
      await db.calendarConnection.update({
        where: { id: conn.id },
        data: {
          lastError: (error instanceof Error ? error.message : 'Calendar sync failed').slice(
            0,
            500,
          ),
          ...(reconnect ? { status: 'needs_reconnect' } : {}),
        },
      });
      // A provider that is down is retried by the queue; a revoked grant is not.
      if (
        !reconnect &&
        !(error instanceof CalendarProviderError && error.status !== null && error.status < 500)
      ) {
        throw error;
      }
    }
  }
}
