import { Injectable } from '@nestjs/common';
import type { ListUsersQuery, UserType } from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type UserRecord = Prisma.UserGetPayload<object>;

/**
 * Data access for identities, sessions and challenges. Auth queries are inherently cross-org
 * (sign-in happens before we know the org); admin listings scope by userType/org explicitly.
 */
@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  // ── users ──

  findUserById(id: string, db: DbClient = this.db) {
    return db.user.findFirst({ where: { id, deletedAt: null } });
  }

  findUserByEmail(userType: UserType, email: string, db: DbClient = this.db) {
    return db.user.findFirst({ where: { userType, email, deletedAt: null } });
  }

  findUserByPhone(userType: UserType, phone: string, db: DbClient = this.db) {
    return db.user.findFirst({ where: { userType, phone, deletedAt: null } });
  }

  /** Internal users, newest first; fetches limit + 1 so the caller can tell if more exist. */
  listInternalUsers(query: ListUsersQuery, db: DbClient = this.db) {
    return db.user.findMany({
      where: {
        userType: 'internal',
        deletedAt: null,
        ...(query.status ? { status: query.status } : {}),
        ...(query.q
          ? { OR: [{ email: { contains: query.q } }, { fullName: { contains: query.q } }] }
          : {}),
        ...(query.cursor ? { id: { lt: query.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
  }

  async platformOrgId(db: DbClient = this.db): Promise<string> {
    const org = await db.organization.findFirst({
      where: { type: 'platform', deletedAt: null },
      select: { id: true },
    });
    if (!org) throw new Error('Platform organization missing; run pnpm db:seed');
    return org.id;
  }

  // ── sessions and refresh tokens ──

  findRefreshToken(tokenHash: string, db: DbClient = this.db) {
    return db.refreshToken.findUnique({
      where: { tokenHash },
      include: { session: { include: { user: true } } },
    });
  }

  /** Marks a token rotated only if nobody else did; false means another request won. */
  async markRotated(tokenId: bigint, at: Date, db: DbClient): Promise<boolean> {
    const result = await db.refreshToken.updateMany({
      where: { id: tokenId, rotatedAt: null },
      data: { rotatedAt: at },
    });
    return result.count === 1;
  }

  activeSessions(userId: string, now: Date, db: DbClient = this.db) {
    return db.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  /** Revokes the given sessions (or all of the user's) and returns the IDs that changed. */
  async revokeSessions(
    where: { userId: string; sessionIds?: string[] },
    reason: string,
    at: Date,
    db: DbClient,
  ): Promise<string[]> {
    const filter = {
      userId: where.userId,
      revokedAt: null,
      ...(where.sessionIds ? { id: { in: where.sessionIds } } : {}),
    };
    const sessions = await db.userSession.findMany({ where: filter, select: { id: true } });
    if (sessions.length === 0) return [];
    const ids = sessions.map((s) => s.id);
    await db.userSession.updateMany({
      where: { id: { in: ids }, revokedAt: null },
      data: { revokedAt: at, revokeReason: reason },
    });
    return ids;
  }

  // ── challenges ──

  latestChallenge(target: string, purpose: string, db: DbClient = this.db) {
    return db.authChallenge.findFirst({
      where: { target, purpose },
      orderBy: { createdAt: 'desc' },
    });
  }

  findChallenge(id: string, purpose: string, db: DbClient = this.db) {
    return db.authChallenge.findFirst({ where: { id, purpose } });
  }

  async incrementAttempts(id: string, db: DbClient = this.db): Promise<void> {
    await db.authChallenge.update({ where: { id }, data: { attempts: { increment: 1 } } });
  }

  /** Consumes a challenge exactly once; false if it was already used. */
  async consumeChallenge(id: string, at: Date, db: DbClient): Promise<boolean> {
    const result = await db.authChallenge.updateMany({
      where: { id, consumedAt: null },
      data: { consumedAt: at, secretEnc: null },
    });
    return result.count === 1;
  }

  /** Voids a user's open challenges of one purpose, e.g. older invite links. */
  async voidOpenChallenges(userId: string, purpose: string, at: Date, db: DbClient): Promise<void> {
    await db.authChallenge.updateMany({
      where: { userId, purpose, consumedAt: null },
      data: { consumedAt: at, secretEnc: null },
    });
  }
}
