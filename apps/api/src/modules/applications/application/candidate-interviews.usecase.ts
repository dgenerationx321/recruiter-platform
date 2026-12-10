import { Injectable } from '@nestjs/common';
import type {
  MyApplication,
  PickInterviewSlotRequest,
  RequestRescheduleRequest,
} from '@recruit/contracts';
import { CandidateDirectory } from '../../candidates';
import { InterviewErrors } from '../domain/interview-errors';
import { type InterviewContextRow, InterviewsRepository } from '../infra/interviews.repository';
import { ApplicationAccess } from './application-access.service';
import { InterviewWorkflow } from './interview-workflow.service';
import { MyApplicationsUseCase } from './my-applications.usecase';

/** FR-CAN-13: the candidate picks an offered time or asks for another one. */
@Injectable()
export class CandidateInterviewsUseCase {
  constructor(
    private readonly interviews: InterviewsRepository,
    private readonly access: ApplicationAccess,
    private readonly candidates: CandidateDirectory,
    private readonly workflow: InterviewWorkflow,
    private readonly mine: MyApplicationsUseCase,
  ) {}

  pickSlot(id: string, input: PickInterviewSlotRequest): Promise<MyApplication> {
    return this.on(id, (iv, userId) =>
      this.workflow.pickSlot(iv, input, { userId, type: 'candidate' }),
    );
  }

  requestReschedule(id: string, input: RequestRescheduleRequest): Promise<MyApplication> {
    return this.on(id, (iv, userId) =>
      this.workflow.requestReschedule(iv, input.note, { userId, type: 'candidate' }),
    );
  }

  private async on(
    id: string,
    change: (iv: InterviewContextRow, userId: string) => Promise<void>,
  ): Promise<MyApplication> {
    const actor = this.access.actor('candidate');
    const me = await this.candidates.self();
    const iv = await this.interviews.find(await this.access.tenantId(), id);
    // Only their own rounds, and only while the application is in play.
    if (!iv || iv.candidateId !== me.id || iv.application.status !== 'active') {
      throw InterviewErrors.notFound();
    }
    await change(iv, actor.userId);
    const view = (await this.mine.list()).find((a) => a.id === iv.applicationId);
    if (!view) throw InterviewErrors.notFound();
    return view;
  }
}
