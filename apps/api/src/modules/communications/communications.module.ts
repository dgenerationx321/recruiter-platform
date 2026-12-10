import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { ApplicationsModule } from '../applications';
import { AuthModule } from '../auth';
import { CandidatesModule } from '../candidates';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { NotificationsModule } from '../notifications';
import { OrganizationsModule } from '../organizations';
import { CommunicationsController } from './api/communications.controller';
import { MessageLogUseCase } from './application/message-log.usecase';
import { SendMessagesUseCase } from './application/send-messages.usecase';
import { TemplatesUseCase } from './application/templates.usecase';
import { CommunicationsRepository } from './infra/communications.repository';

/**
 * Communications (FR-REC-14, FR-ADM-07): message templates, sending them to candidates and the
 * log of what was sent. Delivery is the worker's; applications, candidates and preferences are
 * reached through their modules' exported services.
 */
@Module({
  imports: [
    AuthModule,
    IamModule,
    ActivityAuditModule,
    OrganizationsModule,
    JobsModule,
    CandidatesModule,
    ApplicationsModule,
    NotificationsModule,
  ],
  controllers: [CommunicationsController],
  providers: [CommunicationsRepository, TemplatesUseCase, SendMessagesUseCase, MessageLogUseCase],
})
export class CommunicationsModule {}
