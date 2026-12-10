import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type CancelInterviewRequest,
  CancelInterviewRequestSchema,
  type ClientInterviewDetail,
  type ClientInterviewListItem,
  type ClientInterviewsQuery,
  ClientInterviewsQuerySchema,
  type ClientSubmissionDetail,
  type InterviewFeedbackRequest,
  InterviewFeedbackRequestSchema,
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
import { ClientInterviewsUseCase } from '../application/client-interviews.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CLI-09: the client's interview rounds and scorecards. Own org only. */
@Controller('client')
export class ClientInterviewsController {
  constructor(private readonly interviews: ClientInterviewsUseCase) {}

  @Get('interviews')
  @RequirePermission('interviews.feedback.create')
  list(
    @Query(new ZodPipe(ClientInterviewsQuerySchema)) query: ClientInterviewsQuery,
  ): Promise<ClientInterviewListItem[]> {
    return this.interviews.list(query);
  }

  @Get('interviews/:id')
  @RequirePermission('interviews.feedback.create')
  detail(@Param('id', id) interviewId: string): Promise<ClientInterviewDetail> {
    return this.interviews.detail(interviewId);
  }

  @Post('interviews/:id/feedback')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.feedback.create')
  feedback(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(InterviewFeedbackRequestSchema)) body: InterviewFeedbackRequest,
  ): Promise<ClientInterviewDetail> {
    return this.interviews.feedback(interviewId, body);
  }

  @Get('interviewers')
  @RequirePermission('interviews.interview.manage')
  interviewers(): Promise<PersonRef[]> {
    return this.interviews.interviewers();
  }

  @Post('submissions/:id/interviews')
  @RequirePermission('interviews.interview.manage')
  schedule(
    @Param('id', id) submissionId: string,
    @Body(new ZodPipe(ScheduleInterviewRequestSchema)) body: ScheduleInterviewRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.interviews.schedule(submissionId, body);
  }

  @Post('interviews/:id/reschedule')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  reschedule(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(RescheduleInterviewRequestSchema)) body: RescheduleInterviewRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.interviews.reschedule(interviewId, body);
  }

  @Post('interviews/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  cancel(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(CancelInterviewRequestSchema)) body: CancelInterviewRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.interviews.cancel(interviewId, body);
  }

  @Post('interviews/:id/outcome')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  outcome(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(InterviewOutcomeRequestSchema)) body: InterviewOutcomeRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.interviews.outcome(interviewId, body);
  }

  @Post('interviews/:id/slot')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('interviews.interview.manage')
  pickSlot(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(PickInterviewSlotRequestSchema)) body: PickInterviewSlotRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.interviews.pickSlot(interviewId, body);
  }
}
