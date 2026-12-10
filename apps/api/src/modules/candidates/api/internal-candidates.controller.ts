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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  type ExportJobItem,
  type CandidateDocumentItem,
  type CandidateListItem,
  type CandidateSearchResult,
  type CreateCandidateRequest,
  CreateCandidateRequestSchema,
  type FileDownload,
  type InternalCandidateDetail,
  type ListCandidatesQuery,
  ListCandidatesQuerySchema,
  type Page,
  type RevealedContact,
  type SearchCandidatesRequest,
  SearchCandidatesRequestSchema,
  type InterpretedSearch,
  type PlainSearchRequest,
  PlainSearchRequestSchema,
  UlidSchema,
  type UpdateCandidateRequest,
  UpdateCandidateRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { CandidateAccess } from '../application/candidate-access.service';
import { CandidateLoader } from '../application/candidate-loader.service';
import { CandidateViews } from '../application/candidate-views.service';
import { CreateCandidateUseCase } from '../application/create-candidate.usecase';
import { DownloadResumeUseCase } from '../application/download-resume.usecase';
import { ListCandidatesUseCase } from '../application/list-candidates.usecase';
import { RevealContactUseCase } from '../application/reveal-contact.usecase';
import { InterpretSearchUseCase } from '../application/interpret-search.usecase';
import { SearchCandidatesUseCase } from '../application/search-candidates.usecase';
import { ExportCandidatesUseCase } from '../application/export-candidates.usecase';
import { UpdateCandidateUseCase } from '../application/update-candidate.usecase';
import { UploadResumeUseCase } from '../application/upload-resume.usecase';
import { ResumeUpload } from './resume-upload';

const id = new ZodPipe(UlidSchema);

/** The candidate database in our workspace (FR-REC-07). */
@Controller('internal/candidates')
export class InternalCandidatesController {
  constructor(
    private readonly listCandidates: ListCandidatesUseCase,
    private readonly loader: CandidateLoader,
    private readonly access: CandidateAccess,
    private readonly views: CandidateViews,
    private readonly createCandidate: CreateCandidateUseCase,
    private readonly updateCandidate: UpdateCandidateUseCase,
    private readonly revealContact: RevealContactUseCase,
    private readonly uploadResume: UploadResumeUseCase,
    private readonly downloadResume: DownloadResumeUseCase,
    private readonly searchCandidates: SearchCandidatesUseCase,
    private readonly exportCandidates: ExportCandidatesUseCase,
    private readonly interpretSearch: InterpretSearchUseCase,
  ) {}

  /** v2: "Java devs in Pune, 3–5 yrs" → the search filters, for the form to show and run. */
  @Post('search/interpret')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.candidate.search')
  interpret(
    @Body(new ZodPipe(PlainSearchRequestSchema)) body: PlainSearchRequest,
  ): Promise<InterpretedSearch> {
    return this.interpretSearch.execute(body);
  }

  @Get()
  @RequirePermission('candidates.candidate.search')
  list(
    @Query(new ZodPipe(ListCandidatesQuerySchema)) query: ListCandidatesQuery,
  ): Promise<Page<CandidateListItem>> {
    return this.listCandidates.execute(query);
  }

  /** FR-REC-05: keywords (AND, OR, NOT, "phrases") with skill, experience, CTC and other filters. */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.candidate.search')
  search(
    @Body(new ZodPipe(SearchCandidatesRequestSchema)) body: SearchCandidatesRequest,
  ): Promise<CandidateSearchResult> {
    return this.searchCandidates.execute(body);
  }

  /** FR-PLT-07: the same search as a spreadsheet, built in the background. */
  @Post('export')
  @RequirePermission('candidates.candidate.export')
  export(
    @Body(new ZodPipe(SearchCandidatesRequestSchema)) body: SearchCandidatesRequest,
  ): Promise<ExportJobItem> {
    return this.exportCandidates.execute(body);
  }

  /** 409 CANDIDATE_DUPLICATE with the existing candidate's id when the email or phone is taken. */
  @Post()
  @RequirePermission('candidates.candidate.manage')
  create(
    @Body(new ZodPipe(CreateCandidateRequestSchema)) body: CreateCandidateRequest,
  ): Promise<InternalCandidateDetail> {
    return this.createCandidate.execute(body);
  }

  @Get(':id')
  @RequirePermission('candidates.candidate.read')
  async get(@Param('id', id) candidateId: string): Promise<InternalCandidateDetail> {
    return this.views.internal(await this.loader.load(candidateId), this.access.internalRights());
  }

  @Patch(':id')
  @RequirePermission('candidates.candidate.manage')
  update(
    @Param('id', id) candidateId: string,
    @Body(new ZodPipe(UpdateCandidateRequestSchema)) body: UpdateCandidateRequest,
  ): Promise<InternalCandidateDetail> {
    return this.updateCandidate.execute(candidateId, body);
  }

  /** Unmasked email and phone; each call is written to the audit log. */
  @Post(':id/reveal-contact')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.contact.reveal')
  reveal(@Param('id', id) candidateId: string): Promise<RevealedContact> {
    return this.revealContact.execute(candidateId);
  }

  /** multipart/form-data with the resume in `file`; the parser fills empty profile fields. */
  @Post(':id/resumes')
  @RequirePermission('candidates.candidate.manage')
  @UseInterceptors(ResumeUpload)
  upload(
    @Param('id', id) candidateId: string,
    @UploadedFile() file: IncomingFile | undefined,
  ): Promise<CandidateDocumentItem> {
    return this.uploadResume.forInternal(candidateId, file);
  }

  @Get(':id/resumes/:documentId/download')
  @RequirePermission('candidates.candidate.read')
  download(
    @Param('id', id) candidateId: string,
    @Param('documentId', id) documentId: string,
  ): Promise<FileDownload> {
    return this.downloadResume.forInternal(candidateId, documentId);
  }
}
