import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  type JdDraft,
  type JdDraftRequest,
  JdDraftRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { JdDraftsUseCase } from '../application/jd-drafts.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CLI-04: AI job-description drafts for people who raise jobs, ours and the client's. */
@Controller()
export class JdDraftsController {
  constructor(private readonly drafts: JdDraftsUseCase) {}

  @Post(['internal/jd-drafts', 'client/jd-drafts'])
  @RequirePermission('jobs.job.create')
  request(@Body(new ZodPipe(JdDraftRequestSchema)) body: JdDraftRequest): Promise<JdDraft> {
    return this.drafts.request(body);
  }

  @Get(['internal/jd-drafts/:id', 'client/jd-drafts/:id'])
  @RequirePermission('jobs.job.create')
  get(@Param('id', id) draftId: string): Promise<JdDraft> {
    return this.drafts.get(draftId);
  }
}
