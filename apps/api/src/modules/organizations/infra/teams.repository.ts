import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

const WITH_MEMBERS = {
  members: { select: { userId: true }, orderBy: { addedAt: 'asc' } },
} as const;

export type TeamRecord = Prisma.TeamGetPayload<{ include: typeof WITH_MEMBERS }>;

@Injectable()
export class TeamsRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  /** Teams of the platform org; `ledBy` narrows to teams one lead runs (the "team" scope). */
  list(orgId: string, ledBy?: string): Promise<TeamRecord[]> {
    return this.prisma.client.team.findMany({
      where: { orgId, deletedAt: null, ...(ledBy ? { leadUserId: ledBy } : {}) },
      include: WITH_MEMBERS,
      orderBy: { name: 'asc' },
    });
  }

  find(id: string, orgId: string, db: DbClient = this.prisma.client): Promise<TeamRecord | null> {
    return db.team.findFirst({ where: { id, orgId, deletedAt: null }, include: WITH_MEMBERS });
  }

  findByName(orgId: string, name: string, db: DbClient = this.prisma.client) {
    return db.team.findFirst({ where: { orgId, name, deletedAt: null }, select: { id: true } });
  }

  async replaceMembers(
    teamId: string,
    userIds: string[],
    addedBy: string,
    db: DbClient,
  ): Promise<void> {
    await db.teamMember.deleteMany({ where: { teamId } });
    if (userIds.length > 0) {
      await db.teamMember.createMany({
        data: [...new Set(userIds)].map((userId) => ({ teamId, userId, addedBy })),
      });
    }
  }

  /** IDs of everyone in the teams a user leads, for "team"-scoped queries in other modules. */
  async memberIdsLedBy(leadUserId: string): Promise<string[]> {
    const rows = await this.prisma.client.teamMember.findMany({
      where: { team: { leadUserId, deletedAt: null } },
      select: { userId: true },
    });
    return [...new Set([leadUserId, ...rows.map((row) => row.userId)])];
  }
}
