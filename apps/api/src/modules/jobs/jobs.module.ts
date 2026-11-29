import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { MastersModule } from '../masters';
import { ClientJobsController } from './api/client-jobs.controller';
import { InternalJobsController } from './api/internal-jobs.controller';
import { CloneJobUseCase } from './application/clone-job.usecase';
import { CreateJobUseCase } from './application/create-job.usecase';
import { JobAccess } from './application/job-access.service';
import { JobInputs } from './application/job-inputs.service';
import { JobLoader } from './application/job-loader.service';
import { JobViews } from './application/job-views.service';
import { JobWorkloadUseCase } from './application/job-workload.usecase';
import { ListAssigneesUseCase } from './application/list-assignees.usecase';
import { ListJobsUseCase } from './application/list-jobs.usecase';
import { SetJobAssignmentsUseCase } from './application/set-job-assignments.usecase';
import { TransitionJobUseCase } from './application/transition-job.usecase';
import { UpdateJobUseCase } from './application/update-job.usecase';
import { JobsRepository } from './infra/jobs.repository';

/**
 * Job requisitions (FR-CLI-03, FR-CLI-05, FR-REC-02..04): creation from both portals, the
 * approval workflow and state machine, assignments and workload. Organizations is global, so
 * its ClientDirectory and TeamDirectory are injected without importing it.
 */
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, MastersModule],
  controllers: [InternalJobsController, ClientJobsController],
  providers: [
    JobsRepository,
    JobAccess,
    JobInputs,
    JobViews,
    JobLoader,
    ListJobsUseCase,
    CreateJobUseCase,
    UpdateJobUseCase,
    TransitionJobUseCase,
    CloneJobUseCase,
    SetJobAssignmentsUseCase,
    JobWorkloadUseCase,
    ListAssigneesUseCase,
  ],
})
export class JobsModule {}
