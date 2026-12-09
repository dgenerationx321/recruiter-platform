import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { CandidatesModule } from '../candidates';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { MastersModule } from '../masters';
import { CandidateApplicationsController } from './api/candidate-applications.controller';
import { ClientSubmissionsController } from './api/client-submissions.controller';
import { InternalApplicationsController } from './api/internal-applications.controller';
import { ApplicationAccess } from './application/application-access.service';
import { ApplicationDirectory } from './application/application-directory.service';
import { ApplicationMover } from './application/application-mover.service';
import { ApplicationViews } from './application/application-views.service';
import { ApplyUseCase } from './application/apply.usecase';
import { MoveApplicationUseCase } from './application/move-application.usecase';
import { ClientSubmissionsUseCase } from './application/client-submissions.usecase';
import { ConsentsUseCase } from './application/consents.usecase';
import { MyApplicationsUseCase } from './application/my-applications.usecase';
import { SubmitApplicationUseCase } from './application/submit-application.usecase';
import { QcUseCase } from './application/qc.usecase';
import { ReadPipelineUseCase } from './application/read-pipeline.usecase';
import { ScreeningCallsUseCase } from './application/screening-calls.usecase';
import { TagCandidatesUseCase } from './application/tag-candidates.usecase';
import { ApplicationsRepository } from './infra/applications.repository';

/**
 * Applications and the pipeline (FR-CAN-06, FR-CAN-07, FR-REC-08, FR-REC-09): applying,
 * tagging, the stage machine, and the candidate's tracker. Jobs and candidates are reached
 * only through their modules' exported services.
 */
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    MastersModule,
    JobsModule,
    CandidatesModule,
  ],
  controllers: [
    CandidateApplicationsController,
    InternalApplicationsController,
    ClientSubmissionsController,
  ],
  providers: [
    ApplicationsRepository,
    ApplicationAccess,
    ApplicationMover,
    ApplicationViews,
    ApplyUseCase,
    MyApplicationsUseCase,
    TagCandidatesUseCase,
    ReadPipelineUseCase,
    MoveApplicationUseCase,
    ApplicationDirectory,
    ScreeningCallsUseCase,
    QcUseCase,
    ConsentsUseCase,
    SubmitApplicationUseCase,
    ClientSubmissionsUseCase,
  ],
  exports: [ApplicationDirectory],
})
export class ApplicationsModule {}
