import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../infra/infra.module';
import type { CandidateSource } from '../domain/candidate-document';

const LOCATION = {
  select: { id: true, name: true, kind: true, parent: { select: { name: true } } },
} as const;

function place(l: { id: bigint; name: string; kind: string; parent: { name: string } | null }) {
  return {
    id: l.id.toString(),
    name: l.name,
    state: l.kind === 'state' ? l.name : (l.parent?.name ?? null),
  };
}

/** Reads a candidate, the names the index needs and the primary resume's text. */
@Injectable()
export class CandidateSourceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Null when the candidate no longer exists or was deleted. */
  async load(id: string): Promise<CandidateSource | null> {
    const c = await this.prisma.client.candidate.findFirst({
      where: { id, deletedAt: null },
      include: {
        currentLocation: LOCATION,
        preferredLocations: { orderBy: { position: 'asc' }, include: { location: LOCATION } },
        skills: { orderBy: { position: 'asc' }, include: { skill: { select: { name: true } } } },
        experiences: { orderBy: { position: 'asc' }, select: { title: true, company: true } },
        educations: {
          orderBy: { position: 'asc' },
          select: { degree: true, qualification: { select: { name: true } } },
        },
        documents: {
          where: { deletedAt: null, docType: 'resume', isPrimary: true },
          select: { textContent: true },
          take: 1,
        },
      },
    });
    if (!c) return null;
    return {
      ...c,
      currentLocation: c.currentLocation ? place(c.currentLocation) : null,
      preferredLocations: c.preferredLocations.map((l) => place(l.location)),
      skills: c.skills.map((s) => ({ id: s.skillId.toString(), name: s.skill.name })),
      experiences: c.experiences,
      qualifications: [...new Set(c.educations.map((e) => e.qualification?.name ?? e.degree))],
      resumeText: c.documents[0]?.textContent ?? null,
    };
  }
}
