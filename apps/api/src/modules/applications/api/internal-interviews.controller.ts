import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ApplicationDetail,
  type CancelInterviewRequest,
  CancelInterviewRequestSchema,
  type InterviewOutcomeRequest,
  InterviewOutcomeRequestSchema,
  type PersonRef,
  type PickInterviewSlotRequest,
  PickInterviewSlotRequestSchema,
  type RescheduleInterviewRequest,
  RescheduleInterviewRequestSchema,
  type ScheduleInterviewRequest,
  ScheduleInterviewRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { InternalInterviewsUseCase } from '../application/internal-interviews.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-REC-16: interview coordination by our team. Job scope is checked per job. */
@Controller('internal')
export class InternalInterviewsController {
  constructor(private readonly interviews: InternalInterviewsUseCase) {}

  @Get('applications/:id/interviewers')
  @RequirePermission('interviews.interview.manage')
  interviewers(@Param('id', id) applicationId: string): Promise<PersonRef[]> {
    return this.interviews.interviewers(applicationId);
  }

  @Post('applications/:id/interviews')
  @RequirePermission('interviews.interview.manage')
  schedule(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(ScheduleInterviewRequestSchema)) body: ScheduleInterviewRequest,
  ): Promise<ApplicationDetail> {
    return this.interviews.schedule(applicationId, body);
  }

  @Post('interviews/:id/reschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  reschedule(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(RescheduleInterviewRequestSchema)) body: RescheduleInterviewRequest,
  ): Promise<ApplicationDetail> {
    return this.interviews.reschedule(interviewId, body);
  }

  @Post('interviews/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  cancel(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(CancelInterviewRequestSchema)) body: CancelInterviewRequest,
  ): Promise<ApplicationDetail> {
    return this.interviews.cancel(interviewId, body);
  }

  @Post('interviews/:id/outcome')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  outcome(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(InterviewOutcomeRequestSchema)) body: InterviewOutcomeRequest,
  ): Promise<ApplicationDetail> {
    return this.interviews.outcome(interviewId, body);
  }

  @Post('interviews/:id/slot')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  pickSlot(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(PickInterviewSlotRequestSchema)) body: PickInterviewSlotRequest,
  ): Promise<ApplicationDetail> {
    return this.interviews.pickSlot(interviewId, body);
  }
}
