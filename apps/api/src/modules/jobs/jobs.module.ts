import { Module } from '@nestjs/common';
import { JdDraftsController } from './api/jd-drafts.controller';
import { JobSeekerController } from './api/job-seeker.controller';
import { JobBoard } from './application/job-board.service';
import { JobSeekerUseCase } from './application/job-seeker.usecase';
import { JdDraftsUseCase } from './application/jd-drafts.usecase';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { IamModule } from '../iam';
import { MastersModule } from '../masters';
import { ClientJobsController } from './api/client-jobs.controller';
import { InternalJobsController } from './api/internal-jobs.controller';
import { PublicJobsController } from './api/public-jobs.controller';
import { CloneJobUseCase } from './application/clone-job.usecase';
import { CreateJobUseCase } from './application/create-job.usecase';
import { GetPublicJobUseCase } from './application/get-public-job.usecase';
import { JobAccess } from './application/job-access.service';
import { JobGate } from './application/job-gate.service';
import { JobInputs } from './application/job-inputs.service';
import { JobLoader } from './application/job-loader.service';
import { JobViews } from './application/job-views.service';
import { JobWorkloadUseCase } from './application/job-workload.usecase';
import { ListAssigneesUseCase } from './application/list-assignees.usecase';
import { ListJobsUseCase } from './application/list-jobs.usecase';
import { PublicJobViews } from './application/public-job-views.service';
import { SearchJobBoardUseCase } from './application/search-job-board.usecase';
import { SetJobAssignmentsUseCase } from './application/set-job-assignments.usecase';
import { TransitionJobUseCase } from './application/transition-job.usecase';
import { UpdateJobUseCase } from './application/update-job.usecase';
import { JobBoardSearch } from './infra/job-board-search';
import { JobsRepository } from './infra/jobs.repository';

/**
 * Job requisitions (FR-CLI-03, FR-CLI-05, FR-REC-02..04): creation from both portals, the
 * approval workflow and state machine, assignments and workload, and the public job board
 * (FR-CAN-04, FR-CAN-05). Organizations is global, so
 * its ClientDirectory and TeamDirectory are injected without importing it.
 */
import { IntegrationsModule } from '../integrations';
import { PartnerJobsController } from './api/partner-jobs.controller';
import { PartnerJobsUseCase } from './application/partner-jobs.usecase';
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, MastersModule, IntegrationsModule],
  controllers: [
    InternalJobsController,
    ClientJobsController,
    PublicJobsController,
    PartnerJobsController,
    JdDraftsController,
    JobSeekerController,
  ],
  providers: [
    PartnerJobsUseCase,
    JdDraftsUseCase,
    JobBoard,
    JobSeekerUseCase,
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
    JobBoardSearch,
    PublicJobViews,
    SearchJobBoardUseCase,
    GetPublicJobUseCase,
    JobGate,
  ],
  exports: [JobGate, JobBoard],
})
export class JobsModule {}
