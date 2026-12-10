import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  type ResumeHelpItem,
  type ResumeHelpRequest,
  ResumeHelpRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ResumeHelpUseCase } from '../application/resume-help.usecase';

/** FR-CAN-12: AI help with the candidate's resume, optionally against a job. */
@Controller('candidate/resume-help')
export class ResumeHelpController {
  constructor(private readonly help: ResumeHelpUseCase) {}

  @Post()
  @RequirePermission('candidates.self.manage')
  request(
    @Body(new ZodPipe(ResumeHelpRequestSchema)) body: ResumeHelpRequest,
  ): Promise<ResumeHelpItem> {
    return this.help.request(body);
  }

  @Get()
  @RequirePermission('candidates.self.manage')
  recent(): Promise<ResumeHelpItem[]> {
    return this.help.recent();
  }

  @Get(':id')
  @RequirePermission('candidates.self.manage')
  get(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<ResumeHelpItem> {
    return this.help.get(id);
  }
}
