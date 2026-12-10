import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type GeneratedJd,
  type JdDraft,
  type JdDraftRequest,
  type JdDraftStatus,
  jdHtml,
  newId,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { ClientDirectory } from '../../organizations';
import { JobsRepository } from '../infra/jobs.repository';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Draft not found', { status: HttpStatus.NOT_FOUND });

/**
 * FR-CLI-04: an AI-written job description from a few facts. The request is stored and queued;
 * the worker writes the draft (CLAUDE.md: never call AI in a request handler) and the page polls
 * for it. Drafts are the requester's own.
 */
@Injectable()
export class JdDraftsUseCase {
  constructor(
    private readonly repository: JobsRepository,
    private readonly clients: ClientDirectory,
    private readonly outbox: OutboxService,
  ) {}

  async request(input: JdDraftRequest): Promise<JdDraft> {
    const actor = RequestContext.requireActor();
    const orgId = await this.clients.platformOrgId();
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await tx.jdDraft.create({
        data: {
          id,
          orgId,
          requestedBy: actor.userId,
          requesterOrgId: actor.orgId ?? orgId,
          input,
        },
      });
      await this.outbox.enqueue(tx, {
        type: 'jd.requested',
        aggregateType: 'jd_draft',
        aggregateId: id,
        payload: { v: 1, draftId: id },
      });
    });
    return this.get(id);
  }

  async get(id: string): Promise<JdDraft> {
    const actor = RequestContext.requireActor();
    const row = await this.repository.db.jdDraft.findFirst({
      where: { id, orgId: await this.clients.platformOrgId(), requestedBy: actor.userId },
    });
    if (!row) throw notFound();
    const output = row.output as GeneratedJd | null;
    return {
      id: row.id,
      status: row.status as JdDraftStatus,
      input: row.input as JdDraftRequest,
      mode: row.mode as JdDraft['mode'],
      output: output ? { ...output, html: jdHtml(output) } : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
