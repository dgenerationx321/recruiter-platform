import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  type CandidateDocumentItem,
  type CandidateProfile,
  type FileDownload,
  type ResumeSuggestion,
  type ReviewResumeRequest,
  ReviewResumeRequestSchema,
  UlidSchema,
  type UpdateCandidateProfileRequest,
  UpdateCandidateProfileRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { CandidateViews } from '../application/candidate-views.service';
import { DownloadResumeUseCase } from '../application/download-resume.usecase';
import { GetResumeSuggestionUseCase } from '../application/get-resume-suggestion.usecase';
import { MyCandidate } from '../application/my-candidate.service';
import { ReviewResumeUseCase } from '../application/review-resume.usecase';
import { UpdateMyProfileUseCase } from '../application/update-my-profile.usecase';
import { UploadResumeUseCase } from '../application/upload-resume.usecase';
import { ResumeUpload } from './resume-upload';

const id = new ZodPipe(UlidSchema);

/** The candidate's own profile and resumes in the candidate portal (FR-CAN-02, FR-CAN-03). */
@Controller('candidate')
export class CandidateProfileController {
  constructor(
    private readonly mine: MyCandidate,
    private readonly views: CandidateViews,
    private readonly updateProfile: UpdateMyProfileUseCase,
    private readonly uploadResume: UploadResumeUseCase,
    private readonly suggestion: GetResumeSuggestionUseCase,
    private readonly reviewResume: ReviewResumeUseCase,
    private readonly downloadResume: DownloadResumeUseCase,
  ) {}

  /** Created on first visit, or linked to the profile our team already holds for them. */
  @Get('profile')
  @RequirePermission('candidates.self.manage')
  async profile(): Promise<CandidateProfile> {
    return this.views.profile(await this.mine.load());
  }

  @Patch('profile')
  @RequirePermission('candidates.self.manage')
  update(
    @Body(new ZodPipe(UpdateCandidateProfileRequestSchema)) body: UpdateCandidateProfileRequest,
  ): Promise<CandidateProfile> {
    return this.updateProfile.execute(body);
  }

  /** multipart/form-data with the resume in `file`. Parsing runs in the background. */
  @Post('resumes')
  @RequirePermission('candidates.self.manage')
  @UseInterceptors(ResumeUpload)
  upload(@UploadedFile() file: IncomingFile | undefined): Promise<CandidateDocumentItem> {
    return this.uploadResume.forSelf(file);
  }

  /** What the parser read from the resume, for the candidate to confirm. */
  @Get('resumes/:id/suggestion')
  @RequirePermission('candidates.self.manage')
  suggest(@Param('id', id) documentId: string): Promise<ResumeSuggestion> {
    return this.suggestion.execute(documentId);
  }

  @Post('resumes/:id/review')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  review(
    @Param('id', id) documentId: string,
    @Body(new ZodPipe(ReviewResumeRequestSchema)) body: ReviewResumeRequest,
  ): Promise<CandidateDocumentItem> {
    return this.reviewResume.execute(documentId, body);
  }

  @Get('resumes/:id/download')
  @RequirePermission('candidates.self.manage')
  download(@Param('id', id) documentId: string): Promise<FileDownload> {
    return this.downloadResume.forSelf(documentId);
  }
}
