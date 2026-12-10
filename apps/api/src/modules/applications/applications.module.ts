import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { MyCalendarFeedController, PublicCalendarController } from './api/calendar-feed.controller';
import { CalendarFeedUseCase } from './application/calendar-feed.usecase';
import { InternalPreScreenController, PublicPreScreenController } from './api/prescreen.controller';
import { PreScreenUseCase } from './application/prescreen.usecase';
import { PreScreensRepository } from './infra/prescreens.repository';
import { CandidatesModule } from '../candidates';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { MastersModule } from '../masters';
import { BillingModule } from '../billing';
import { SettingsModule } from '../settings';
import { CandidateApplicationsController } from './api/candidate-applications.controller';
import { CandidateInterviewsController } from './api/candidate-interviews.controller';
import { ClientInterviewsController } from './api/client-interviews.controller';
import { ClientSubmissionsController } from './api/client-submissions.controller';
import { InternalApplicationsController } from './api/internal-applications.controller';
import { InternalInterviewsController } from './api/internal-interviews.controller';
import { ClientOffersController } from './api/client-offers.controller';
import { InternalOffersController } from './api/internal-offers.controller';
import { ClientOffersUseCase } from './application/client-offers.usecase';
import { InternalOffersUseCase } from './application/internal-offers.usecase';
import { OfferViews } from './application/offer-views.service';
import { OfferWorkflow } from './application/offer-workflow.service';
import { OffersRepository } from './infra/offers.repository';
import { CandidateInterviewsUseCase } from './application/candidate-interviews.usecase';
import { ClientInterviewsUseCase } from './application/client-interviews.usecase';
import { InternalInterviewsUseCase } from './application/internal-interviews.usecase';
import { InterviewViews } from './application/interview-views.service';
import { InterviewWorkflow } from './application/interview-workflow.service';
import { InterviewsRepository } from './infra/interviews.repository';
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
import { MatchCandidatesUseCase } from './application/match-candidates.usecase';
import { RecommendedJobsUseCase } from './application/recommended-jobs.usecase';
import { TagCandidatesUseCase } from './application/tag-candidates.usecase';
import { ApplicationsRepository } from './infra/applications.repository';

/**
 * Applications and the pipeline (FR-CAN-06, FR-CAN-07, FR-REC-08, FR-REC-09): applying,
 * tagging, the stage machine, the candidate's tracker, and the steps that own workflow stages
 * (QC, consent, submission, the client's review, interviews, offers and joining: FR-CLI-09,
 * FR-CLI-10, FR-REC-16, FR-REC-17). Jobs and candidates are reached
 * only through their modules' exported services.
 */
import { ExportsModule } from '../exports';
import { ExportPipelineUseCase } from './application/export-pipeline.usecase';
import {
  CandidateOffersController,
  InternalJoiningDocumentsController,
} from './api/joining-documents.controller';
import { JoiningDocumentsUseCase } from './application/joining-documents.usecase';
import { FilesModule } from '../files';
import {
  InternalVoiceInterviewController,
  PublicVoiceInterviewController,
} from './api/voice-interviews.controller';
import { VoiceInterviewsUseCase } from './application/voice-interviews.usecase';
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    MastersModule,
    JobsModule,
    CandidatesModule,
    SettingsModule,
    BillingModule,
    ExportsModule,
    FilesModule,
  ],
  controllers: [
    InternalVoiceInterviewController,
    PublicVoiceInterviewController,
    CandidateOffersController,
    InternalJoiningDocumentsController,
    CandidateApplicationsController,
    InternalApplicationsController,
    ClientSubmissionsController,
    InternalInterviewsController,
    ClientInterviewsController,
    CandidateInterviewsController,
    InternalOffersController,
    ClientOffersController,
    MyCalendarFeedController,
    PublicCalendarController,
    InternalPreScreenController,
    PublicPreScreenController,
  ],
  providers: [
    ApplicationsRepository,
    ExportPipelineUseCase,
    JoiningDocumentsUseCase,
    VoiceInterviewsUseCase,
    ApplicationAccess,
    ApplicationMover,
    ApplicationViews,
    ApplyUseCase,
    MyApplicationsUseCase,
    TagCandidatesUseCase,
    MatchCandidatesUseCase,
    RecommendedJobsUseCase,
    ReadPipelineUseCase,
    MoveApplicationUseCase,
    ApplicationDirectory,
    ScreeningCallsUseCase,
    QcUseCase,
    ConsentsUseCase,
    SubmitApplicationUseCase,
    ClientSubmissionsUseCase,
    InterviewsRepository,
    CalendarFeedUseCase,
    PreScreensRepository,
    PreScreenUseCase,
    InterviewViews,
    InterviewWorkflow,
    InternalInterviewsUseCase,
    ClientInterviewsUseCase,
    CandidateInterviewsUseCase,
    OffersRepository,
    OfferViews,
    OfferWorkflow,
    InternalOffersUseCase,
    ClientOffersUseCase,
  ],
  exports: [ApplicationDirectory],
})
export class ApplicationsModule {}
