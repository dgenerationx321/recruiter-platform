import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  dedupeBasis,
  type ParseStatus,
  profileScore,
  type StoredResumeParse,
} from '@recruit/contracts';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/infra.module';
import type { FillPatch, FillTarget } from '../domain/profile-fill';
import type { VocabularyEntry } from '../domain/vocabulary';

const VOCABULARY_TTL_MS = 10 * 60 * 1000;

const WITH_CANDIDATE = {
  candidate: {
    include: {
      skills: { select: { skillId: true }, orderBy: { position: 'asc' } },
      _count: { select: { experiences: true, educations: true } },
    },
  },
} satisfies Prisma.CandidateDocumentInclude;

export type DocumentWithCandidate = Prisma.CandidateDocumentGetPayload<{
  include: typeof WITH_CANDIDATE;
}>;

function aliases(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((a): a is string => typeof a === 'string') : [];
}

function day(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Reads and writes for resume parsing: documents, the profile they fill, master vocabularies. */
@Injectable()
export class ResumeRepository {
  private cache: { at: number; skills: VocabularyEntry[]; cities: VocabularyEntry[] } | undefined;

  constructor(private readonly prisma: PrismaService) {}

  get db(): DbClient {
    return this.prisma.client;
  }

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn, { timeout: 15_000 });
  }

  loadDocument(id: string, db: DbClient = this.db): Promise<DocumentWithCandidate | null> {
    return db.candidateDocument.findFirst({
      where: { id, deletedAt: null, candidate: { deletedAt: null } },
      include: WITH_CANDIDATE,
    });
  }

  fillTarget(doc: DocumentWithCandidate): FillTarget {
    const c = doc.candidate;
    return {
      fullName: c.fullName,
      email: c.email,
      phone: c.phone,
      dob: day(c.dob),
      headline: c.headline,
      currentTitle: c.currentTitle,
      currentCompany: c.currentCompany,
      totalExpMonths: c.totalExpMonths,
      currentCtcPaise: c.currentCtcPaise === null ? null : Number(c.currentCtcPaise),
      expectedCtcPaise: c.expectedCtcPaise === null ? null : Number(c.expectedCtcPaise),
      noticeDays: c.noticeDays,
      currentLocationId: c.currentLocationId?.toString() ?? null,
      summary: c.summary,
      skillIds: c.skills.map((s) => s.skillId.toString()),
      experiences: c._count.experiences,
      educations: c._count.educations,
    };
  }

  /** Active skills and cities with their aliases, cached for a few minutes. */
  async vocabularies(): Promise<{ skills: VocabularyEntry[]; cities: VocabularyEntry[] }> {
    if (this.cache && Date.now() - this.cache.at < VOCABULARY_TTL_MS) return this.cache;
    const [skills, cities] = await Promise.all([
      this.db.skill.findMany({
        where: { isActive: true },
        select: { id: true, name: true, aliases: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.db.location.findMany({
        where: { isActive: true, kind: 'city' },
        select: { id: true, name: true, aliases: true },
      }),
    ]);
    const entry = (r: { id: bigint; name: string; aliases: unknown }): VocabularyEntry => ({
      id: r.id.toString(),
      name: r.name,
      aliases: aliases(r.aliases),
    });
    this.cache = { at: Date.now(), skills: skills.map(entry), cities: cities.map(entry) };
    return this.cache;
  }

  /** An earlier parse of the very same text, so the AI is not paid twice for one resume. */
  async parsedByHash(hash: string, excludeId?: string): Promise<StoredResumeParse | null> {
    const row = await this.db.candidateDocument.findFirst({
      where: {
        textHash: hash,
        parseStatus: 'parsed',
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: { parsedAt: 'desc' },
      select: { parsedData: true },
    });
    const data = row?.parsedData as StoredResumeParse | null | undefined;
    return data?.v === 1 ? data : null;
  }

  markOutcome(id: string, status: Exclude<ParseStatus, 'queued' | 'parsed'>, error: string) {
    return this.db.candidateDocument.updateMany({
      where: { id, parseStatus: 'queued' },
      data: { parseStatus: status, parseError: error.slice(0, 500), parsedAt: new Date() },
    });
  }

  /** Stores the parse; false when another run already finished this document. */
  async saveParse(
    id: string,
    parse: StoredResumeParse,
    text: string,
    hash: string,
    db: DbClient,
  ): Promise<boolean> {
    const result = await db.candidateDocument.updateMany({
      where: { id, parseStatus: 'queued' },
      data: {
        parseStatus: 'parsed',
        parseError: null,
        parsedAt: new Date(),
        parsedData: parse as unknown as Prisma.InputJsonObject,
        textContent: text,
        textHash: hash,
      },
    });
    return result.count === 1;
  }

  contactHolders(orgId: string, contact: { email?: string; phone?: string }, db: DbClient) {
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

  /** Applies the fill patch, bumping the version so open editors notice the change. */
  async applyFill(candidateId: string, patch: FillPatch, db: DbClient): Promise<void> {
    const c = patch.columns;
    await db.candidate.update({
      where: { id: candidateId },
      data: {
        ...(c.fullName !== undefined ? { fullName: c.fullName } : {}),
        ...(c.email !== undefined ? { email: c.email } : {}),
        ...(c.phone !== undefined ? { phone: c.phone } : {}),
        ...(c.dob !== undefined ? { dob: new Date(`${c.dob}T00:00:00.000Z`) } : {}),
        ...(c.headline !== undefined ? { headline: c.headline } : {}),
        ...(c.currentTitle !== undefined ? { currentTitle: c.currentTitle } : {}),
        ...(c.currentCompany !== undefined ? { currentCompany: c.currentCompany } : {}),
        ...(c.totalExpMonths !== undefined ? { totalExpMonths: c.totalExpMonths } : {}),
        ...(c.currentCtcPaise !== undefined ? { currentCtcPaise: BigInt(c.currentCtcPaise) } : {}),
        ...(c.expectedCtcPaise !== undefined
          ? { expectedCtcPaise: BigInt(c.expectedCtcPaise) }
          : {}),
        ...(c.noticeDays !== undefined ? { noticeDays: c.noticeDays } : {}),
        ...(c.currentLocationId !== undefined
          ? { currentLocationId: BigInt(c.currentLocationId) }
          : {}),
        ...(c.summary !== undefined ? { summary: c.summary } : {}),
        version: { increment: 1 },
      },
    });
    if (patch.addSkills.length > 0) {
      const last = await db.candidateSkill.aggregate({
        where: { candidateId },
        _max: { position: true },
      });
      const start = (last._max.position ?? -1) + 1;
      await db.candidateSkill.createMany({
        data: patch.addSkills.map((s, i) => ({
          candidateId,
          skillId: BigInt(s.skillId),
          years: s.years,
          position: start + i,
        })),
        skipDuplicates: true,
      });
    }
    if (patch.experiences) {
      await db.candidateExperience.createMany({
        data: patch.experiences.map((e, position) => ({
          candidateId,
          position,
          title: e.title,
          company: e.company,
          startDate: e.startMonth ? new Date(`${e.startMonth}-01T00:00:00.000Z`) : null,
          endDate: e.endMonth ? new Date(`${e.endMonth}-01T00:00:00.000Z`) : null,
          isCurrent: e.isCurrent,
          description: e.description,
        })),
      });
    }
    if (patch.educations) {
      await db.candidateEducation.createMany({
        data: patch.educations.map((e, position) => ({
          candidateId,
          position,
          degree: e.degree,
          institution: e.institution,
          specialization: e.specialization,
          startYear: e.startYear,
          endYear: e.endYear,
          grade: e.grade,
        })),
      });
    }
  }

  /**
   * Recomputes the profile's completeness score and dedupe columns (the same rules the API
   * applies). `duplicateOf` marks a clash found while filling contact details.
   */
  async refreshDerived(
    candidateId: string,
    db: DbClient,
    duplicateOf: string | null,
  ): Promise<void> {
    const c = await db.candidate.findUniqueOrThrow({
      where: { id: candidateId },
      include: {
        _count: {
          select: { experiences: true, educations: true, skills: true, preferredLocations: true },
        },
        documents: { where: { deletedAt: null, docType: 'resume' }, select: { id: true }, take: 1 },
      },
    });
    const basis = dedupeBasis(c.fullName, day(c.dob));
    const key = basis ? createHash('sha256').update(basis).digest('hex') : null;
    const sameKey = key
      ? await db.candidate.findFirst({
          where: { orgId: c.orgId, dedupeKey: key, deletedAt: null, id: { not: c.id } },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        })
      : null;
    await db.candidate.update({
      where: { id: c.id },
      data: {
        profileScore: profileScore({
          fullName: c.fullName,
          hasContact: Boolean(c.email || c.phone),
          headline: c.headline,
          currentTitle: c.currentTitle,
          totalExpMonths: c.totalExpMonths,
          experiences: c._count.experiences,
          educations: c._count.educations,
          skills: c._count.skills,
          currentCtcPaise: c.currentCtcPaise,
          expectedCtcPaise: c.expectedCtcPaise,
          noticeDays: c.noticeDays,
          currentLocationId: c.currentLocationId,
          preferredLocations: c._count.preferredLocations,
          hasResume: c.documents.length > 0,
        }),
        dedupeKey: key,
        possibleDuplicateOfId: duplicateOf ?? sameKey?.id ?? c.possibleDuplicateOfId,
      },
    });
  }
}
