import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type AssigneeOption,
  type CloseJobRequest,
  CloseJobRequestSchema,
  type CreateInternalJobRequest,
  CreateInternalJobRequestSchema,
  type InternalJobDetail,
  type InternalJobListItem,
  type JobTransitionRequest,
  JobTransitionRequestSchema,
  type JobWorkloadItem,
  type JobClientOption,
  type ListAssigneesQuery,
  type ListJobClientsQuery,
  ListJobClientsQuerySchema,
  ListAssigneesQuerySchema,
  type ListInternalJobsQuery,
  ListInternalJobsQuerySchema,
  type Page,
  type RequestJobChangesRequest,
  RequestJobChangesRequestSchema,
  type SetJobAssignmentsRequest,
  SetJobAssignmentsRequestSchema,
  UlidSchema,
  type UpdateInternalJobRequest,
  UpdateInternalJobRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ClientDirectory } from '../../organizations';
import { CloneJobUseCase } from '../application/clone-job.usecase';
import { CreateJobUseCase } from '../application/create-job.usecase';
import { JobLoader } from '../application/job-loader.service';
import { JobWorkloadUseCase } from '../application/job-workload.usecase';
import { ListAssigneesUseCase } from '../application/list-assignees.usecase';
import { ListJobsUseCase } from '../application/list-jobs.usecase';
import { SetJobAssignmentsUseCase } from '../application/set-job-assignments.usecase';
import { TransitionJobUseCase } from '../application/transition-job.usecase';
import { UpdateJobUseCase } from '../application/update-job.usecase';

const id = new ZodPipe(UlidSchema);
const transition = new ZodPipe(JobTransitionRequestSchema);

/**
 * Jobs in the recruitment workspace: FR-REC-02 (create and enrich), FR-REC-03 (approval and
 * publishing) and FR-REC-04 (assignments, workload). Route permissions are the coarse gate; the
 * use cases check the scope on each job.
 */
@Controller('internal/jobs')
export class InternalJobsController {
  constructor(
    private readonly listJobs: ListJobsUseCase,
    private readonly loader: JobLoader,
    private readonly createJob: CreateJobUseCase,
    private readonly updateJob: UpdateJobUseCase,
    private readonly transitionJob: TransitionJobUseCase,
    private readonly cloneJob: CloneJobUseCase,
    private readonly setAssignments: SetJobAssignmentsUseCase,
    private readonly workload: JobWorkloadUseCase,
    private readonly assignees: ListAssigneesUseCase,
    private readonly clientDirectory: ClientDirectory,
  ) {}

  @Get()
  @RequirePermission('jobs.job.read')
  list(
    @Query(new ZodPipe(ListInternalJobsQuerySchema)) query: ListInternalJobsQuery,
  ): Promise<Page<InternalJobListItem>> {
    return this.listJobs.internal(query);
  }

  @Get('workload')
  @RequirePermission('jobs.assignment.manage')
  getWorkload(): Promise<JobWorkloadItem[]> {
    return this.workload.execute();
  }

  /** Recruiters can raise jobs without client-admin rights, so they get their own picker. */
  @Get('clients')
  @RequirePermission('jobs.job.create')
  async listClients(
    @Query(new ZodPipe(ListJobClientsQuerySchema)) query: ListJobClientsQuery,
  ): Promise<JobClientOption[]> {
    const clients = await this.clientDirectory.search(query.q, query.limit);
    return clients.map((client) => ({ id: client.id, name: client.name }));
  }

  @Get('assignees')
  @RequirePermission('jobs.assignment.manage')
  listAssignees(
    @Query(new ZodPipe(ListAssigneesQuerySchema)) query: ListAssigneesQuery,
  ): Promise<AssigneeOption[]> {
    return this.assignees.execute(query);
  }

  @Post()
  @RequirePermission('jobs.job.create')
  create(
    @Body(new ZodPipe(CreateInternalJobRequestSchema)) body: CreateInternalJobRequest,
  ): Promise<InternalJobDetail> {
    return this.createJob.forInternal(body);
  }

  @Get(':id')
  @RequirePermission('jobs.job.read')
  async get(@Param('id', id) jobId: string): Promise<InternalJobDetail> {
    return this.loader.view((await this.loader.load(jobId, 'internal')).job, 'internal');
  }

  @Patch(':id')
  @RequirePermission('jobs.job.create')
  update(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(UpdateInternalJobRequestSchema)) body: UpdateInternalJobRequest,
  ): Promise<InternalJobDetail> {
    return this.updateJob.execute(jobId, body, 'internal');
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.create')
  submit(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'submit', body, 'internal');
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.approve')
  approve(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'approve', body, 'internal');
  }

  /** Submit and approve in one step, for approvers posting their own job. */
  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.approve')
  publish(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.publish(jobId, body);
  }

  @Post(':id/request-changes')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.approve')
  requestChanges(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(RequestJobChangesRequestSchema)) body: RequestJobChangesRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'request_changes', body, 'internal');
  }

  @Post(':id/pause')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.update')
  pause(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'pause', body, 'internal');
  }

  @Post(':id/resume')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.update')
  resume(
    @Param('id', id) jobId: string,
    @Body(transition) body: JobTransitionRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'resume', body, 'internal');
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('jobs.job.create')
  close(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(CloseJobRequestSchema)) body: CloseJobRequest,
  ): Promise<InternalJobDetail> {
    return this.transitionJob.execute(jobId, 'close', body, 'internal');
  }

  @Post(':id/clone')
  @RequirePermission('jobs.job.create')
  clone(@Param('id', id) jobId: string): Promise<InternalJobDetail> {
    return this.cloneJob.execute(jobId, 'internal');
  }

  @Put(':id/assignments')
  @RequirePermission('jobs.assignment.manage')
  assign(
    @Param('id', id) jobId: string,
    @Body(new ZodPipe(SetJobAssignmentsRequestSchema)) body: SetJobAssignmentsRequest,
  ): Promise<InternalJobDetail> {
    return this.setAssignments.execute(jobId, body);
  }
}
