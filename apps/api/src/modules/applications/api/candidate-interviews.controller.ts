import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type MyApplication,
  type PickInterviewSlotRequest,
  PickInterviewSlotRequestSchema,
  type RequestRescheduleRequest,
  RequestRescheduleRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { CandidateInterviewsUseCase } from '../application/candidate-interviews.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CAN-13: the candidate's side of their interviews. */
@Controller('candidate/interviews')
export class CandidateInterviewsController {
  constructor(private readonly interviews: CandidateInterviewsUseCase) {}

  @Post(':id/slot')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  pickSlot(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(PickInterviewSlotRequestSchema)) body: PickInterviewSlotRequest,
  ): Promise<MyApplication> {
    return this.interviews.pickSlot(interviewId, body);
  }

  @Post(':id/reschedule-request')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  requestReschedule(
    @Param('id', id) interviewId: string,
    @Body(new ZodPipe(RequestRescheduleRequestSchema)) body: RequestRescheduleRequest,
  ): Promise<MyApplication> {
    return this.interviews.requestReschedule(interviewId, body);
  }
}
