import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ApplicationScreening,
  type OverrideScoreRequest,
  OverrideScoreRequestSchema,
  type ScreeningState,
  type ScreenJobRequest,
  ScreenJobRequestSchema,
  type ScreenJobResult,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ScreeningUseCase } from '../application/screening.usecase';

const id = new ZodPipe(UlidSchema);

/** AI screening results and actions (FR-REC-10). Job scope is checked per application. */
@Controller('internal')
export class ScreeningController {
  constructor(private readonly screening: ScreeningUseCase) {}

  @Get('applications/:id/screening')
  @RequirePermission('screening.ai.read')
  get(@Param('id', id) applicationId: string): Promise<ScreeningState> {
    return this.screening.get(applicationId);
  }

  @Post('applications/:id/screening/rerun')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission('screening.ai.run')
  rerun(@Param('id', id) applicationId: string): Promise<ScreeningState> {
    return this.screening.rerun(applicationId);
  }

  @Post('applications/:id/screening/override')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('screening.ai.run')
  override(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(OverrideScoreRequestSchema)) body: OverrideScoreRequest,
  ): Promise<ApplicationScreening> {
    return this.screening.override(applicationId, body);
  }

  @Post('jobs/:jobId/screen')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission('screening.ai.run')
  screenJob(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(ScreenJobRequestSchema)) body: ScreenJobRequest,
  ): Promise<ScreenJobResult> {
    return this.screening.screenJob(jobId, body.scope);
  }
}
