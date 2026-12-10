import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  type CreateResumeRequest,
  CreateResumeRequestSchema,
  type ResumeDoc,
  type ResumeDocSummary,
  UlidSchema,
  type UpdateResumeRequest,
  UpdateResumeRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ResumeBuilderUseCase } from '../application/resume-builder.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CAN-11: the candidate's built resumes. Their own only. */
@Controller('candidate/built-resumes')
export class ResumeBuilderController {
  constructor(private readonly resumes: ResumeBuilderUseCase) {}

  @Get()
  @RequirePermission('candidates.self.manage')
  list(): Promise<ResumeDocSummary[]> {
    return this.resumes.list();
  }

  @Post()
  @RequirePermission('candidates.self.manage')
  create(
    @Body(new ZodPipe(CreateResumeRequestSchema)) body: CreateResumeRequest,
  ): Promise<ResumeDoc> {
    return this.resumes.create(body);
  }

  @Get(':id')
  @RequirePermission('candidates.self.manage')
  get(@Param('id', id) resumeId: string): Promise<ResumeDoc> {
    return this.resumes.get(resumeId);
  }

  @Put(':id')
  @RequirePermission('candidates.self.manage')
  update(
    @Param('id', id) resumeId: string,
    @Body(new ZodPipe(UpdateResumeRequestSchema)) body: UpdateResumeRequest,
  ): Promise<ResumeDoc> {
    return this.resumes.update(resumeId, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('candidates.self.manage')
  remove(@Param('id', id) resumeId: string): Promise<void> {
    return this.resumes.remove(resumeId);
  }
}
