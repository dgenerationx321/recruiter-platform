import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  type ClientJobDetail,
  type ClientJobListItem,
  type CloseJobRequest,
  CloseJobRequestSchema,
  type CreateClientJobRequest,
  CreateClientJobRequestSchema,
  type JobTransitionRequest,
  JobTransitionRequestSchema,
  type ListClientJobsQuery,
  ListClientJobsQuerySchema,
  type Page,
  UlidSchema,
  type UpdateClientJobRequest,
  UpdateClientJobRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { CloneJobUseCase } from '../application/clone-job.usecase';
import { CreateJobUseCase } from '../application/create-job.usecase';
import { JobLoader } from '../application/job-loader.service';
import { ListJobsUseCase } from '../application/list-jobs.usecase';
import { TransitionJobUseCase } from '../application/transition-job.usecase';
import { UpdateJobUseCase } from '../application/update-job.usecase';

const id = new ZodPipe(UlidSchema);
const transition = new ZodPipe(JobTransitionRequestSchema);

/**
 * Jobs in the client portal (FR-CLI-03, FR-CLI-05). The client is always the caller's own
 * organization; another client's job id answers 404.
 */
@Controller('client/jobs')
export class ClientJobsController {
  constructor(
    private readonly listJobs: ListJobsUseCase,
    private readonly loader: JobLoader,
    private readonly createJob: CreateJobUseCase,
    private readonly updateJob: UpdateJobUseCase,
    private readonly transitionJob: TransitionJobUseCase,
    private readonly cloneJob: CloneJobUseCase,
  ) {}

  @Get()
  @RequirePermission('jobs.job.read', { minScope: 'org' })
  list(
    @Query(new ZodPipe(ListClientJobsQuerySchema)) query: ListClientJobsQuery,
  ): Promise<Page<ClientJobListItem>> {
    return this.listJobs.client(query);
  }

  @Post()
  @RequirePermission('jobs.job.create', { minScope: 'org' })
  create(
    @Body(new ZodPipe(CreateClientJobRequestSchema)) body: CreateClientJobRequest,
  ): Promise<ClientJobDetail> {
    return this.createJob.forClient(body);
  }

  @Get(':id')
  @RequirePermission('jobs.job.read', { minScope: 'org' })
  async get(@Param('id', id) jobId: string): Promise<ClientJobDetail> {
    return this.loader.view((await this.loader.load(jobId, 'client')).job, 'client');
  }

  @Patch(':id')
  @RequirePermission('jobs.job.create', { minScope: 'org' })
  update(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(UpdateClientJobRequestSchema)) body: UpdateClientJobRequest,
  ): Promise<ClientJobDetail> {
    return this.updateJob.execute(jobId, body, 'client');
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.create', { minScope: 'org' })
  submit(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<ClientJobDetail> {
    return this.transitionJob.execute(jobId, 'submit', body, 'client');
  }

  /** A hiring freeze: the job leaves the job board but keeps its candidates. */
  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.update', { minScope: 'org' })
  pause(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<ClientJobDetail> {
    return this.transitionJob.execute(jobId, 'pause', body, 'client');
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.update', { minScope: 'org' })
  resume(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<ClientJobDetail> {
    return this.transitionJob.execute(jobId, 'resume', body, 'client');
  }

  /** Client admins close any job; requesters can withdraw theirs before approval. */
  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.create', { minScope: 'org' })
  close(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(CloseJobRequestSchema)) body: CloseJobRequest,
  ): Promise<ClientJobDetail> {
    return this.transitionJob.execute(jobId, 'close', body, 'client');
  }

  @Post(':id/clone')
  @RequirePermission('jobs.job.create', { minScope: 'org' })
  clone(@Param('id', id) jobId: string): Promise<ClientJobDetail> {
    return this.cloneJob.execute(jobId, 'client');
  }
}
