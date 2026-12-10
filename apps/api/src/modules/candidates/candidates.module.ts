import { Module } from '@nestjs/common';
import { CandidateMatcher } from './infra/candidate-matcher';
import { ResumeBuilderController } from './api/resume-builder.controller';
import { PrivacyController } from './api/privacy.controller';
import { PrivacyUseCase } from './application/privacy.usecase';
import { ResumeBuilderUseCase } from './application/resume-builder.usecase';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { FilesModule } from '../files';
import { IamModule } from '../iam';
import { MastersModule } from '../masters';
import { CandidateImportsController } from './api/candidate-imports.controller';
import { CandidateProfileController } from './api/candidate-profile.controller';
import { InternalCandidatesController } from './api/internal-candidates.controller';
import { CandidateAccess } from './application/candidate-access.service';
import { CandidateDirectory } from './application/candidate-directory.service';
import { CandidateInputs } from './application/candidate-inputs.service';
import { CandidateLoader } from './application/candidate-loader.service';
import { CandidateViews } from './application/candidate-views.service';
import { CandidateWriter } from './application/candidate-writer.service';
import { CreateCandidateUseCase } from './application/create-candidate.usecase';
import { DownloadResumeUseCase } from './application/download-resume.usecase';
import { GetResumeSuggestionUseCase } from './application/get-resume-suggestion.usecase';
import { ImportViews } from './application/import-views.service';
import { ListCandidatesUseCase } from './application/list-candidates.usecase';
import { MyCandidate } from './application/my-candidate.service';
import { ReadImportsUseCase } from './application/read-imports.usecase';
import { RevealContactUseCase } from './application/reveal-contact.usecase';
import { ReviewResumeUseCase } from './application/review-resume.usecase';
import { SearchCandidatesUseCase } from './application/search-candidates.usecase';
import { InterpretSearchUseCase } from './application/interpret-search.usecase';
import { StartImportUseCase } from './application/start-import.usecase';
import { UpdateCandidateUseCase } from './application/update-candidate.usecase';
import { UpdateMyProfileUseCase } from './application/update-my-profile.usecase';
import { UploadResumeUseCase } from './application/upload-resume.usecase';
import { CandidateSearch } from './infra/candidate-search';
import { CandidatesRepository } from './infra/candidates.repository';
import { ImportsRepository } from './infra/imports.repository';

/**
 * Candidate profiles and resumes (FR-CAN-02, FR-CAN-03, FR-REC-05, FR-REC-07): the candidate's
 * own profile, the candidate database for our team with search and bulk import, dedupe and
 * contact masking. Parsing and indexing run in
 * the worker from this module's outbox events.
 */
import { ExportsModule } from '../exports';
import { ExportCandidatesUseCase } from './application/export-candidates.usecase';
import { JobsModule } from '../jobs';
import { ResumeHelpController } from './api/resume-help.controller';
import { ResumeHelpUseCase } from './application/resume-help.usecase';
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    MastersModule,
    FilesModule,
    ExportsModule,
    JobsModule,
  ],
  controllers: [
    ResumeHelpController,
    PrivacyController,
    ResumeBuilderController,
    CandidateProfileController,
    InternalCandidatesController,
    CandidateImportsController,
  ],
  providers: [
    CandidateMatcher,
    ExportCandidatesUseCase,
    ResumeHelpUseCase,
    ResumeBuilderUseCase,
    PrivacyUseCase,
    CandidatesRepository,
    CandidateAccess,
    CandidateInputs,
    CandidateViews,
    CandidateWriter,
    CandidateLoader,
    MyCandidate,
    UpdateMyProfileUseCase,
    UploadResumeUseCase,
    GetResumeSuggestionUseCase,
    ReviewResumeUseCase,
    DownloadResumeUseCase,
    CreateCandidateUseCase,
    UpdateCandidateUseCase,
    RevealContactUseCase,
    ListCandidatesUseCase,
    CandidateSearch,
    SearchCandidatesUseCase,
    InterpretSearchUseCase,
    ImportsRepository,
    ImportViews,
    StartImportUseCase,
    ReadImportsUseCase,
    CandidateDirectory,
  ],
  exports: [CandidateDirectory, CandidateMatcher],
})
export class CandidatesModule {}
