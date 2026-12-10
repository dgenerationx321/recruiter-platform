import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

/** A joining with its check-ins, as every read carries it. */
export const JOINING_INCLUDE = {
  followUps: { orderBy: { day: 'asc' } },
} satisfies Prisma.JoiningInclude;

export type OfferRow = Prisma.OfferGetPayload<object>;
export type JoiningRow = Prisma.JoiningGetPayload<{ include: typeof JOINING_INCLUDE }>;

const OFFER_CONTEXT = {
  application: { include: { submission: { select: { id: true } } } },
  joining: true,
} satisfies Prisma.OfferInclude;
export type OfferContextRow = Prisma.OfferGetPayload<{ include: typeof OFFER_CONTEXT }>;

const JOINING_CONTEXT = {
  ...JOINING_INCLUDE,
  application: { include: { submission: { select: { id: true } } } },
} satisfies Prisma.JoiningInclude;
export type JoiningContextRow = Prisma.JoiningGetPayload<{ include: typeof JOINING_CONTEXT }>;

/** Offers, joinings and follow-ups, always scoped by the tenant org. */
@Injectable()
export class OffersRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  findOffer(orgId: string, id: string, db: DbClient = this.db): Promise<OfferContextRow | null> {
    return db.offer.findFirst({ where: { id, orgId }, include: OFFER_CONTEXT });
  }

  offerFor(applicationId: string, db: DbClient = this.db) {
    return db.offer.findUnique({ where: { applicationId }, include: { joining: true } });
  }

  createOffer(data: Prisma.OfferUncheckedCreateInput, db: DbClient) {
    return db.offer.create({ data });
  }

  /** Optimistic update; false when the offer changed since `version` was read. */
  async updateOffer(
    id: string,
    version: number,
    data: Prisma.OfferUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.offer.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  findJoining(
    orgId: string,
    id: string,
    db: DbClient = this.db,
  ): Promise<JoiningContextRow | null> {
    return db.joining.findFirst({ where: { id, orgId }, include: JOINING_CONTEXT });
  }

  async createJoining(
    data: Prisma.JoiningUncheckedCreateInput,
    followUps: { day: number; dueOn: Date; id: string }[],
    db: DbClient,
  ): Promise<void> {
    await db.joining.create({ data });
    if (followUps.length > 0) {
      await db.joiningFollowUp.createMany({
        data: followUps.map((f) => ({ ...f, joiningId: data.id })),
      });
    }
  }

  async updateJoining(
    id: string,
    version: number,
    data: Prisma.JoiningUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.joining.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    return count === 1;
  }

  findFollowUp(orgId: string, id: string) {
    return this.db.joiningFollowUp.findFirst({
      where: { id, joining: { orgId } },
      include: { joining: true },
    });
  }

  /** Records a check-in once; false when someone already did. */
  async recordFollowUp(
    id: string,
    data: { outcome: string; note: string | null; doneBy: string },
    db: DbClient,
  ): Promise<boolean> {
    const { count } = await db.joiningFollowUp.updateMany({
      where: { id, doneAt: null },
      data: { ...data, doneAt: new Date() },
    });
    return count === 1;
  }

  /** Pending check-ins for current hires due on or before `until`, oldest first. */
  dueFollowUps(orgId: string, until: Date | null, limit: number) {
    return this.db.joiningFollowUp.findMany({
      where: {
        doneAt: null,
        ...(until ? { dueOn: { lte: until } } : {}),
        joining: { orgId, status: 'joined' },
      },
      include: { joining: true },
      orderBy: [{ dueOn: 'asc' }, { day: 'asc' }],
      take: limit,
    });
  }
}
