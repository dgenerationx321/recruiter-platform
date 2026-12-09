import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from '@nestjs/common';
import {
  type JobRubric,
  type JobRubricState,
  type RubricVersionRequest,
  RubricVersionRequestSchema,
  UlidSchema,
  type UpdateRubricRequest,
  UpdateRubricRequestSchema,
} from '@recruit/contracts';
import { RequestContext, ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { RubricUseCase } from '../application/rubric.usecase';

const id = new ZodPipe(UlidSchema);
const version = new ZodPipe(RubricVersionRequestSchema);

/** A job's AI screening rubric (FR-REC-10, docs/prd.md §6.2). Job scope is checked per job. */
@Controller('internal/jobs/:jobId/rubric')
export class RubricController {
  constructor(private readonly rubric: RubricUseCase) {}

  @Get()
  @RequirePermission('screening.ai.read')
  get(@Param('jobId', id) jobId: string): Promise<JobRubricState> {
    return this.rubric.get(jobId);
  }

  @Put()
  @RequirePermission('screening.rubric.manage')
  update(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(UpdateRubricRequestSchema)) body: UpdateRubricRequest,
  ): Promise<JobRubric> {
    return this.rubric.update(jobId, body);
  }

  @Post('lock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('screening.rubric.manage')
  lock(
    @Param('jobId', id) jobId: string,
    @Body(version) body: RubricVersionRequest,
  ): Promise<JobRubric> {
    return this.rubric.lock(jobId, body.version, RequestContext.requireActor().userId);
  }

  @Post('unlock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('screening.rubric.manage')
  unlock(
    @Param('jobId', id) jobId: string,
    @Body(version) body: RubricVersionRequest,
  ): Promise<JobRubric> {
    return this.rubric.unlock(jobId, body.version);
  }

  @Post('regenerate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('screening.rubric.manage')
  regenerate(
    @Param('jobId', id) jobId: string,
    @Body(version) body: RubricVersionRequest,
  ): Promise<JobRubric> {
    return this.rubric.regenerate(jobId, body.version);
  }
}
