import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ApplyRequest,
  ApplyRequestSchema,
  type MyApplication,
  UlidSchema,
  type WithdrawApplicationRequest,
  WithdrawApplicationRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ApplyUseCase } from '../application/apply.usecase';
import { MyApplicationsUseCase } from '../application/my-applications.usecase';

const id = new ZodPipe(UlidSchema);

/** The candidate applies and tracks applications (FR-CAN-06, FR-CAN-07). */
@Controller('candidate')
export class CandidateApplicationsController {
  constructor(
    private readonly apply: ApplyUseCase,
    private readonly mine: MyApplicationsUseCase,
  ) {}

  @Post('jobs/:jobId/apply')
  @RequirePermission('candidates.self.manage')
  applyTo(
    @Param('jobId', id) jobId: string,
    @Body(new ZodPipe(ApplyRequestSchema)) body: ApplyRequest,
  ): Promise<MyApplication> {
    return this.apply.execute(jobId, body);
  }

  @Get('applications')
  @RequirePermission('candidates.self.manage')
  list(): Promise<MyApplication[]> {
    return this.mine.list();
  }

  @Post('applications/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  withdraw(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(WithdrawApplicationRequestSchema)) body: WithdrawApplicationRequest,
  ): Promise<MyApplication> {
    return this.mine.withdraw(applicationId, body);
  }
}
