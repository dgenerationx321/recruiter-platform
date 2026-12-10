import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import {
  type ApplicationDetail,
  type FollowUpQuery,
  FollowUpQuerySchema,
  type FollowUpQueueItem,
  type MakeOfferRequest,
  MakeOfferRequestSchema,
  type RecordExitRequest,
  RecordExitRequestSchema,
  type RecordFollowUpRequest,
  RecordFollowUpRequestSchema,
  type RecordJoiningRequest,
  RecordJoiningRequestSchema,
  UlidSchema,
  type UpdateOfferRequest,
  UpdateOfferRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { InternalOffersUseCase } from '../application/internal-offers.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-REC-17: offers, joining and post-joining check-ins. Job scope is checked per job. */
@Controller('internal')
export class InternalOffersController {
  constructor(private readonly offers: InternalOffersUseCase) {}

  @Post('applications/:id/offer')
  @RequirePermission('offers.offer.manage')
  make(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(MakeOfferRequestSchema)) body: MakeOfferRequest,
  ): Promise<ApplicationDetail> {
    return this.offers.make(applicationId, body);
  }

  @Post('offers/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('offers.offer.manage')
  update(
    @Param('id', id) offerId: string,
    @Body(new ZodPipe(UpdateOfferRequestSchema)) body: UpdateOfferRequest,
  ): Promise<ApplicationDetail> {
    return this.offers.update(offerId, body);
  }

  @Post('applications/:id/joining')
  @RequirePermission('offers.offer.manage')
  recordJoining(
    @Param('id', id) applicationId: string,
    @Body(new ZodPipe(RecordJoiningRequestSchema)) body: RecordJoiningRequest,
  ): Promise<ApplicationDetail> {
    return this.offers.recordJoining(applicationId, body);
  }

  @Post('joinings/:id/exit')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('offers.offer.manage')
  exit(
    @Param('id', id) joiningId: string,
    @Body(new ZodPipe(RecordExitRequestSchema)) body: RecordExitRequest,
  ): Promise<ApplicationDetail> {
    return this.offers.exit(joiningId, body);
  }

  @Get('follow-ups')
  @RequirePermission('offers.offer.read')
  due(@Query(new ZodPipe(FollowUpQuerySchema)) query: FollowUpQuery): Promise<FollowUpQueueItem[]> {
    return this.offers.due(query);
  }

  @Post('follow-ups/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('offers.offer.manage')
  followUp(
    @Param('id', id) followUpId: string,
    @Body(new ZodPipe(RecordFollowUpRequestSchema)) body: RecordFollowUpRequest,
  ): Promise<ApplicationDetail> {
    return this.offers.followUp(followUpId, body);
  }
}
