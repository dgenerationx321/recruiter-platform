import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { AuthModule } from '../auth';
import { FilesModule } from '../files';
import { IamModule } from '../iam';
import { MastersModule } from '../masters';
import { CandidateProfileController } from './api/candidate-profile.controller';
import { InternalCandidatesController } from './api/internal-candidates.controller';
import { CandidateAccess } from './application/candidate-access.service';
import { CandidateInputs } from './application/candidate-inputs.service';
import { CandidateLoader } from './application/candidate-loader.service';
import { CandidateViews } from './application/candidate-views.service';
import { CandidateWriter } from './application/candidate-writer.service';
import { CreateCandidateUseCase } from './application/create-candidate.usecase';
import { DownloadResumeUseCase } from './application/download-resume.usecase';
import { GetResumeSuggestionUseCase } from './application/get-resume-suggestion.usecase';
import { ListCandidatesUseCase } from './application/list-candidates.usecase';
import { MyCandidate } from './application/my-candidate.service';
import { RevealContactUseCase } from './application/reveal-contact.usecase';
import { ReviewResumeUseCase } from './application/review-resume.usecase';
import { UpdateCandidateUseCase } from './application/update-candidate.usecase';
import { UpdateMyProfileUseCase } from './application/update-my-profile.usecase';
import { UploadResumeUseCase } from './application/upload-resume.usecase';
import { CandidatesRepository } from './infra/candidates.repository';

/**
 * Candidate profiles and resumes (FR-CAN-02, FR-CAN-03, FR-REC-07): the candidate's own profile,
 * the candidate database for our team, dedupe and contact masking. Parsing and indexing run in
 * the worker from this module's outbox events.
 */
@Module({
  imports: [AuthModule, IamModule, ActivityAuditModule, MastersModule, FilesModule],
  controllers: [CandidateProfileController, InternalCandidatesController],
  providers: [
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
  ],
})
export class CandidatesModule {}
