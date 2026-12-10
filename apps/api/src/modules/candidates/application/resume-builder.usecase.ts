import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type CreateResumeRequest,
  newId,
  RESUME_LIMITS,
  type ResumeContent,
  ResumeContentSchema,
  type ResumeDoc,
  type ResumeDocSummary,
  type ResumeTemplate,
  type UpdateResumeRequest,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { resumeFromProfile } from '../domain/resume-prefill';
import { CandidatesRepository } from '../infra/candidates.repository';
import { CandidateViews } from './candidate-views.service';
import { MyCandidate } from './my-candidate.service';

type Row = {
  id: string;
  name: string;
  templateKey: string;
  content: unknown;
  updatedAt: Date;
  version: number;
};

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Resume not found', { status: HttpStatus.NOT_FOUND });

/**
 * FR-CAN-11: resumes the candidate builds from their profile, in several named versions with a
 * template each. The PDF is printed by the browser from the live preview.
 */
@Injectable()
export class ResumeBuilderUseCase {
  constructor(
    private readonly repository: CandidatesRepository,
    private readonly mine: MyCandidate,
    private readonly views: CandidateViews,
  ) {}

  async list(): Promise<ResumeDocSummary[]> {
    const me = await this.mine.load();
    const rows = await this.repository.db.resumeBuilderDoc.findMany({
      where: { candidateId: me.id, deletedAt: null },
      select: { id: true, name: true, templateKey: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      templateKey: r.templateKey as ResumeTemplate,
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async create(input: CreateResumeRequest): Promise<ResumeDoc> {
    const me = await this.mine.load();
    const count = await this.repository.db.resumeBuilderDoc.count({
      where: { candidateId: me.id, deletedAt: null },
    });
    if (count >= RESUME_LIMITS.docs) {
      throw new AppError('LIMIT_REACHED', `You can keep up to ${RESUME_LIMITS.docs} resumes`, {
        status: HttpStatus.CONFLICT,
      });
    }
    const content: ResumeContent =
      input.from === 'profile'
        ? resumeFromProfile(await this.views.profile(me))
        : ResumeContentSchema.parse({});
    const row = await this.repository.db.resumeBuilderDoc.create({
      data: {
        id: newId(),
        orgId: me.orgId,
        candidateId: me.id,
        name: input.name,
        templateKey: input.templateKey,
        content,
      },
    });
    return this.doc(row);
  }

  async get(id: string): Promise<ResumeDoc> {
    return this.doc(await this.own(id));
  }

  async update(id: string, input: UpdateResumeRequest): Promise<ResumeDoc> {
    const row = await this.own(id);
    const { count } = await this.repository.db.resumeBuilderDoc.updateMany({
      where: { id: row.id, version: input.version, deletedAt: null },
      data: {
        name: input.name,
        templateKey: input.templateKey,
        content: input.content,
        version: { increment: 1 },
      },
    });
    if (count !== 1) {
      throw new AppError(CommonErrorCode.CONFLICT, 'This resume changed in another tab. Reload.', {
        status: HttpStatus.CONFLICT,
      });
    }
    return this.get(id);
  }

  async remove(id: string): Promise<void> {
    const row = await this.own(id);
    await this.repository.db.resumeBuilderDoc.update({
      where: { id: row.id },
      data: { deletedAt: new Date() },
    });
  }

  private async own(id: string): Promise<Row> {
    const me = await this.mine.load();
    const row = await this.repository.db.resumeBuilderDoc.findFirst({
      where: { id, candidateId: me.id, deletedAt: null },
    });
    if (!row) throw notFound();
    return row;
  }

  private doc(row: Row): ResumeDoc {
    return {
      id: row.id,
      name: row.name,
      templateKey: row.templateKey as ResumeTemplate,
      // Stored content is re-read through the schema so old drafts gain new defaults.
      content: ResumeContentSchema.parse(row.content),
      updatedAt: row.updatedAt.toISOString(),
      version: row.version,
    };
  }
}
