import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  type ClientSubmissionDetail,
  type MakeOfferRequest,
  MakeOfferRequestSchema,
  type RecordJoiningRequest,
  RecordJoiningRequestSchema,
  UlidSchema,
  type UpdateOfferRequest,
  UpdateOfferRequestSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ClientOffersUseCase } from '../application/client-offers.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-CLI-10: offer and joining updates from the client. Own org only. */
@Controller('client')
export class ClientOffersController {
  constructor(private readonly offers: ClientOffersUseCase) {}

  @Post('submissions/:id/offer')
  @RequirePermission('offers.offer.manage')
  make(
    @Param('id', id) submissionId: string,
    @Body(new ZodPipe(MakeOfferRequestSchema)) body: MakeOfferRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.offers.make(submissionId, body);
  }

  @Post('submissions/:id/joining')
  @RequirePermission('offers.offer.manage')
  recordJoining(
    @Param('id', id) submissionId: string,
    @Body(new ZodPipe(RecordJoiningRequestSchema)) body: RecordJoiningRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.offers.recordJoining(submissionId, body);
  }

  @Post('offers/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('offers.offer.manage')
  update(
    @Param('id', id) offerId: string,
    @Body(new ZodPipe(UpdateOfferRequestSchema)) body: UpdateOfferRequest,
  ): Promise<ClientSubmissionDetail> {
    return this.offers.update(offerId, body);
  }
}
