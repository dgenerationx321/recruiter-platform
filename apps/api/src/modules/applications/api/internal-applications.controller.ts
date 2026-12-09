import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type ApplicationCard,
  type ApplicationDetail,
  type BulkMoveRequest,
  BulkMoveRequestSchema,
  type BulkMoveResult,
  type ListApplicationsQuery,
  ListApplicationsQuerySchema,
  type MoveApplicationRequest,
  MoveApplicationRequestSchema,
  type Page,
  type PipelineSummary,
  type TagCandidatesRequest,
  TagCandidatesRequestSchema,
  type TagCandidatesResult,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { MoveApplicationUseCase } from '../application/move-application.usecase';
import { ReadPipelineUseCase } from '../application/read-pipeline.usecase';
import { TagCandidatesUseCase } from '../application/tag-candidates.usecase';

const id = new ZodPipe(UlidSchema);

/** A job's pipeline for our team (FR-REC-08, FR-REC-09). Job scope is checked per job. */
@Controller('internal')
export class InternalApplicationsController {
  constructor(
    private readonly tag: TagCandidatesUseCase,
    private readonly read: ReadPipelineUseCase,
    private readonly move: MoveApplicationUseCase,
  ) {}

  @Post('jobs/:jobId/applications')
  @RequirePermission('applications.application.create')
  tagCandidates(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(TagCandidatesRequestSchema)) body: TagCandidatesRequest,
  ): Promise<TagCandidatesResult> {
    return this.tag.execute(jobId, body);
  }

  @Get('jobs/:jobId/pipeline')
  @RequirePermission('applications.application.read')
  pipeline(@Param('jobId', id) jobId: string): Promise<PipelineSummary> {
    return this.read.summary(jobId);
  }

  @Get('jobs/:jobId/applications')
  @RequirePermission('applications.application.read')
  list(
    @Param('jobId', id) jobId: string,
    @Query(new ZodPipe(ListApplicationsQuerySchema)) query: ListApplicationsQuery,
  ): Promise<Page<ApplicationCard>> {
    return this.read.list(jobId, query);
  }

  @Post('jobs/:jobId/applications/move')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('applications.application.move')
  moveMany(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(BulkMoveRequestSchema)) body: BulkMoveRequest,
  ): Promise<BulkMoveResult> {
    return this.move.many(jobId, body);
  }

  @Get('applications/:id')
  @RequirePermission('applications.application.read')
  detail(@Param('id', id) applicationId: string): Promise<ApplicationDetail> {
    return this.read.detail(applicationId);
  }

  @Post('applications/:id/move')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('applications.application.move')
  moveOne(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(MoveApplicationRequestSchema)) body: MoveApplicationRequest,
  ): Promise<ApplicationDetail> {
    return this.move.one(applicationId, body);
  }
}
