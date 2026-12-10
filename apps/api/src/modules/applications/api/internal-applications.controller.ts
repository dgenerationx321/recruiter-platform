import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type ExportJobItem,
  type ApplicationCard,
  type ApplicationDetail,
  type BulkMoveRequest,
  type JobMatch,
  type MatchQuery,
  MatchQuerySchema,
  BulkMoveRequestSchema,
  type BulkMoveResult,
  type ListApplicationsQuery,
  type SubmitApplicationRequest,
  SubmitApplicationRequestSchema,
  type LogCallRequest,
  LogCallRequestSchema,
  type QcDecisionRequest,
  QcDecisionRequestSchema,
  type QcQueueItem,
  type RequestQcRequest,
  RequestQcRequestSchema,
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
import { ConsentsUseCase } from '../application/consents.usecase';
import { MoveApplicationUseCase } from '../application/move-application.usecase';
import { SubmitApplicationUseCase } from '../application/submit-application.usecase';
import { QcUseCase } from '../application/qc.usecase';
import { ReadPipelineUseCase } from '../application/read-pipeline.usecase';
import { ExportPipelineUseCase } from '../application/export-pipeline.usecase';
import { ScreeningCallsUseCase } from '../application/screening-calls.usecase';
import { MatchCandidatesUseCase } from '../application/match-candidates.usecase';
import { TagCandidatesUseCase } from '../application/tag-candidates.usecase';

const id = new ZodPipe(UlidSchema);

/** A job's pipeline for our team (FR-REC-08, FR-REC-09). Job scope is checked per job. */
@Controller('internal')
export class InternalApplicationsController {
  constructor(
    private readonly exportPipelineUseCase: ExportPipelineUseCase,
    private readonly tag: TagCandidatesUseCase,
    private readonly read: ReadPipelineUseCase,
    private readonly move: MoveApplicationUseCase,
    private readonly calls: ScreeningCallsUseCase,
    private readonly qc: QcUseCase,
    private readonly consents: ConsentsUseCase,
    private readonly submitter: SubmitApplicationUseCase,
    private readonly matcher: MatchCandidatesUseCase,
  ) {}

  /** FR-REC-06: the best candidates in the database for this job, with reasons. */
  @Get('jobs/:id/matches')
  @RequirePermission('applications.application.create')
  matches(
    @Param('id', id) jobId: string,
    @Query(new ZodPipe(MatchQuerySchema)) query: MatchQuery,
  ): Promise<JobMatch[]> {
    return this.matcher.execute(jobId, query);
  }

  /** FR-CAN-08: ask the candidate to approve sharing with the client. */
  @Post('applications/:id/consent')
  @RequirePermission('applications.application.move')
  requestConsent(@Param('id', id) applicationId: string): Promise<ApplicationDetail> {
    return this.consents.request(applicationId);
  }

  /** FR-REC-13: send to the client. */
  @Post('applications/:id/submit')
  @RequirePermission('submissions.submission.create')
  submit(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(SubmitApplicationRequestSchema)) body: SubmitApplicationRequest,
  ): Promise<ApplicationDetail> {
    return this.submitter.execute(applicationId, body);
  }

  /** FR-REC-11: log a call; an interested, confirmed call can complete L1. */
  @Post('applications/:id/calls')
  @RequirePermission('applications.application.move')
  logCall(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(LogCallRequestSchema)) body: LogCallRequest,
  ): Promise<ApplicationDetail> {
    return this.calls.log(applicationId, body);
  }

  /** FR-REC-12: send to the screener. */
  @Post('applications/:id/qc')
  @RequirePermission('applications.application.move')
  requestQc(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(RequestQcRequestSchema)) body: RequestQcRequest,
  ): Promise<ApplicationDetail> {
    return this.qc.request(applicationId, body);
  }

  @Post('applications/:id/qc/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('screening.qc.decide')
  decideQc(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(QcDecisionRequestSchema)) body: QcDecisionRequest,
  ): Promise<ApplicationDetail> {
    return this.qc.decide(applicationId, body);
  }

  @Get('qc-queue')
  @RequirePermission('screening.qc.decide')
  qcQueue(): Promise<QcQueueItem[]> {
    return this.qc.queue();
  }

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

  /** FR-PLT-07: every application on the job as a spreadsheet, built in the background. */
  @Post('jobs/:jobId/pipeline/export')
  @RequirePermission('applications.application.read')
  exportPipeline(@Param('jobId', id) jobId: string): Promise<ExportJobItem> {
    return this.exportPipelineUseCase.execute(jobId);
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
