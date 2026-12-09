import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ApplyRequest,
  type ConsentResponse,
  ConsentResponseSchema,
  ApplyRequestSchema,
  type MyApplication,
  UlidSchema,
  type WithdrawApplicationRequest,
  WithdrawApplicationRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ApplyUseCase } from '../application/apply.usecase';
import { ConsentsUseCase } from '../application/consents.usecase';
import { MyApplicationsUseCase } from '../application/my-applications.usecase';

const id = new ZodPipe(UlidSchema);

/** The candidate applies and tracks applications (FR-CAN-06, FR-CAN-07). */
@Controller('candidate')
export class CandidateApplicationsController {
  constructor(
    private readonly apply: ApplyUseCase,
    private readonly mine: MyApplicationsUseCase,
    private readonly consents: ConsentsUseCase,
  ) {}

  /** FR-CAN-08: approve or decline sharing the profile with the employer. */
  @Post('consents/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  respond(
    @Param('id', id) consentId: string,
    @Body(new ZodPipe(ConsentResponseSchema)) body: ConsentResponse,
  ): Promise<MyApplication> {
    return this.consents.respond(consentId, body);
  }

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
