import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type ClientSubmissionDetail,
  type ClientSubmissionStatus,
  CommonErrorCode,
  type MakeOfferRequest,
  type RecordJoiningRequest,
  type UpdateOfferRequest,
} from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { ApplicationsRepository } from '../infra/applications.repository';
import { OffersRepository } from '../infra/offers.repository';
import { ApplicationAccess } from './application-access.service';
import { ClientSubmissionsUseCase } from './client-submissions.usecase';
import { OfferWorkflow } from './offer-workflow.service';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Not found', { status: HttpStatus.NOT_FOUND });

/** FR-CLI-10: the client records its offer, the candidate's answer and the joining. */
@Injectable()
export class ClientOffersUseCase {
  constructor(
    private readonly repository: ApplicationsRepository,
    private readonly offers: OffersRepository,
    private readonly access: ApplicationAccess,
    private readonly workflow: OfferWorkflow,
    private readonly submissions: ClientSubmissionsUseCase,
  ) {}

  async make(submissionId: string, input: MakeOfferRequest): Promise<ClientSubmissionDetail> {
    const { actor, app, clientStatus } = await this.submission(submissionId);
    await this.workflow.make(app, clientStatus, input, { userId: actor.userId, type: 'client' });
    return this.submissions.detail(submissionId);
  }

  async recordJoining(
    submissionId: string,
    input: RecordJoiningRequest,
  ): Promise<ClientSubmissionDetail> {
    const { actor, app } = await this.submission(submissionId);
    await this.workflow.recordJoining(app, input, { userId: actor.userId, type: 'client' });
    return this.submissions.detail(submissionId);
  }

  async update(offerId: string, input: UpdateOfferRequest): Promise<ClientSubmissionDetail> {
    const actor = this.client();
    const offer = await this.offers.findOffer(await this.access.tenantId(), offerId);
    const submissionId = offer?.application.submission?.id;
    if (!offer || offer.clientOrgId !== actor.orgId || !submissionId) throw notFound();
    await this.workflow.update(offer, input, { userId: actor.userId, type: 'client' });
    return this.submissions.detail(submissionId);
  }

  private async submission(submissionId: string) {
    const actor = this.client();
    const [row] = await this.repository.clientSubmissions(
      await this.access.tenantId(),
      actor.orgId,
      { id: submissionId },
    );
    if (!row) throw notFound();
    const app = await this.repository.find(row.orgId, row.applicationId);
    if (!app) throw notFound();
    return { actor, app, clientStatus: row.clientStatus as ClientSubmissionStatus };
  }

  private client(): RequestActor & { orgId: string } {
    const actor = RequestContext.requireActor();
    if (actor.userType !== 'client' || !actor.orgId) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return { ...actor, orgId: actor.orgId };
  }
}
