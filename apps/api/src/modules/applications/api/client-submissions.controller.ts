import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ClientDecisionRequest,
  ClientDecisionRequestSchema,
  type ClientSubmissionDetail,
  type ClientSubmissionItem,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ClientSubmissionsUseCase } from '../application/client-submissions.usecase';

const id = new ZodPipe(UlidSchema);

/** The client reviews profiles sent to them (FR-CLI-06, FR-CLI-07). Own org only. */
@Controller('client')
export class ClientSubmissionsController {
  constructor(private readonly submissions: ClientSubmissionsUseCase) {}

  @Get('jobs/:jobId/submissions')
  @RequirePermission('submissions.submission.read')
  list(@Param('jobId', id) jobId: string): Promise<ClientSubmissionItem[]> {
    return this.submissions.list(jobId);
  }

  @Get('submissions/:id')
  @RequirePermission('submissions.submission.read')
  detail(@Param('id', id) submissionId: string): Promise<ClientSubmissionDetail> {
    return this.submissions.detail(submissionId);
  }

  @Post('submissions/:id/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('submissions.submission.decide')
  decide(
    @Param('id', id) submissionId: string,
    @Body(new ZodPipe(ClientDecisionRequestSchema)) body: ClientDecisionRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.submissions.decide(submissionId, body);
  }
}
