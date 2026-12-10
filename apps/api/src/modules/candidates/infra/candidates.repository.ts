import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

const WITH_PROFILE = {
  skills: { orderBy: { position: 'asc' } },
  experiences: { orderBy: { position: 'asc' } },
  educations: { orderBy: { position: 'asc' } },
  preferredLocations: { orderBy: { position: 'asc' } },
  documents: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'desc' },
    include: {
      file: { select: { originalName: true, mime: true, size: true, scanStatus: true } },
    },
  },
} satisfies Prisma.CandidateInclude;

const WITH_LIST = {
  skills: { orderBy: { position: 'asc' }, take: 6 },
} satisfies Prisma.CandidateInclude;

export type CandidateRecord = Prisma.CandidateGetPayload<{ include: typeof WITH_PROFILE }>;
export type CandidateListRecord = Prisma.CandidateGetPayload<{ include: typeof WITH_LIST }>;
export type DocumentRecord = CandidateRecord['documents'][number];

export interface CandidateLinks {
  skills: { skillId: bigint; years: number | null }[];
  preferredLocationIds: bigint[];
  experiences: {
    title: string;
    company: string;
    startDate: Date | null;
    endDate: Date | null;
    isCurrent: boolean;
    description: string | null;
  }[];
  educations: {
    qualificationId: bigint | null;
    degree: string;
    institution: string | null;
    specialization: string | null;
    startYear: number | null;
    endYear: number | null;
    grade: string | null;
  }[];
}

export interface ContactHolder {
  id: string;
  email: string | null;
  phone: string | null;
}

@Injectable()
export class CandidatesRepository {
  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  find(id: string, orgId: string, db: DbClient = this.db): Promise<CandidateRecord | null> {
    return db.candidate.findFirst({ where: { id, orgId, deletedAt: null }, include: WITH_PROFILE });
  }

  findByUser(userId: string, orgId: string, db: DbClient = this.db) {
    return db.candidate.findFirst({
      where: { userId, orgId, deletedAt: null },
      include: WITH_PROFILE,
    });
  }

  /** A profile our team created for this person, not yet linked to any login. */
  findClaimable(orgId: string, email: string | null, phone: string | null, db: DbClient) {
    const or = [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])];
    if (or.length === 0) return Promise.resolve(null);
    return db.candidate.findFirst({
      where: { orgId, userId: null, deletedAt: null, OR: or },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
  }

  /** Candidates already using this email or phone (deleted ones included: the key is unique). */
  contactHolders(
    orgId: string,
    contact: { email?: string | null | undefined; phone?: string | null | undefined },
    db: DbClient = this.db,
  ): Promise<ContactHolder[]> {
    const or = [
      ...(contact.email ? [{ email: contact.email }] : []),
      ...(contact.phone ? [{ phone: contact.phone }] : []),
    ];
    if (or.length === 0) return Promise.resolve([]);
    return db.candidate.findMany({
      where: { orgId, OR: or },
      select: { id: true, email: true, phone: true },
    });
  }

  /** The oldest other candidate with the same name + date of birth (dedupe rule 2). */
  findByDedupeKey(orgId: string, key: string, excludeId: string, db: DbClient) {
    return db.candidate.findFirst({
      where: { orgId, dedupeKey: key, deletedAt: null, id: { not: excludeId } },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
  }

  findNames(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.candidate.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
  }

  create(data: Prisma.CandidateUncheckedCreateInput, db: DbClient) {
    return db.candidate.create({ data });
  }

  /** Optimistic update; false when the profile changed since `version` was read. */
  async updateIfVersion(
    id: string,
    version: number,
    data: Prisma.CandidateUncheckedUpdateManyInput,
    db: DbClient,
  ): Promise<boolean> {
    const result = await db.candidate.updateMany({
      where: { id, version, deletedAt: null },
      data: { ...data, version: { increment: 1 } },
    });
    return result.count === 1;
  }

  /** Derived columns, written after the change they depend on; no version bump. */
  setDerived(
    id: string,
    data: { profileScore: number; dedupeKey: string | null; possibleDuplicateOfId: string | null },
    db: DbClient,
  ) {
    return db.candidate.update({ where: { id }, data });
  }

  /** Replaces whichever lists were sent. */
  async replaceLinks(candidateId: string, links: Partial<CandidateLinks>, db: DbClient) {
    if (links.skills) {
      await db.candidateSkill.deleteMany({ where: { candidateId } });
      await db.candidateSkill.createMany({
        data: links.skills.map((s, position) => ({ candidateId, position, ...s })),
      });
    }
    if (links.preferredLocationIds) {
      await db.candidatePreferredLocation.deleteMany({ where: { candidateId } });
      await db.candidatePreferredLocation.createMany({
        data: links.preferredLocationIds.map((locationId, position) => ({
          candidateId,
          locationId,
          position,
        })),
      });
    }
    if (links.experiences) {
      await db.candidateExperience.deleteMany({ where: { candidateId } });
      await db.candidateExperience.createMany({
        data: links.experiences.map((e, position) => ({ candidateId, position, ...e })),
      });
    }
    if (links.educations) {
      await db.candidateEducation.deleteMany({ where: { candidateId } });
      await db.candidateEducation.createMany({
        data: links.educations.map((e, position) => ({ candidateId, position, ...e })),
      });
    }
  }

  /** Newest first by last change; one extra row tells the caller whether another page exists. */
  list(
    orgId: string,
    filter: { q?: string | undefined; cursor?: string | undefined; limit: number },
  ) {
    return this.db.candidate.findMany({
      where: {
        AND: [
          { orgId, deletedAt: null },
          filter.q
            ? {
                OR: [
                  { fullName: { contains: filter.q } },
                  { currentTitle: { contains: filter.q } },
                  { currentCompany: { contains: filter.q } },
                ],
              }
            : {},
          filter.cursor ? { id: { lt: filter.cursor } } : {},
        ],
      },
      include: WITH_LIST,
      orderBy: { id: 'desc' },
      take: filter.limit + 1,
    });
  }

  /** Search hits as list rows; the caller restores the search order. Hidden profiles drop out. */
  /** Names, addresses and login of several candidates, for sending them messages. */
  contacts(orgId: string, ids: string[]) {
    return this.db.candidate.findMany({
      where: { orgId, id: { in: ids }, deletedAt: null },
      select: { id: true, fullName: true, email: true, phone: true, userId: true },
    });
  }

  listByIds(orgId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.candidate.findMany({
      where: { orgId, id: { in: ids }, deletedAt: null, visibility: { not: 'hidden' } },
      include: WITH_LIST,
    });
  }

  /** Rows for pipeline cards: hidden profiles included, since they still have applications. */
  listForPipeline(orgId: string, ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.candidate.findMany({
      where: { orgId, id: { in: ids }, deletedAt: null },
      include: WITH_LIST,
    });
  }

  addDocument(data: Prisma.CandidateDocumentUncheckedCreateInput, db: DbClient) {
    return db.candidateDocument.create({ data });
  }

  /** The newest resume becomes the primary one. */
  demoteResumes(candidateId: string, db: DbClient) {
    return db.candidateDocument.updateMany({
      where: { candidateId, docType: 'resume', isPrimary: true },
      data: { isPrimary: false },
    });
  }

  findDocument(candidateId: string, documentId: string, db: DbClient = this.db) {
    return db.candidateDocument.findFirst({
      where: { id: documentId, candidateId, deletedAt: null },
      include: {
        file: { select: { originalName: true, mime: true, size: true, scanStatus: true } },
      },
    });
  }

  markReviewed(documentId: string, db: DbClient = this.db) {
    return db.candidateDocument.update({
      where: { id: documentId },
      data: { reviewedAt: new Date() },
    });
  }
}
