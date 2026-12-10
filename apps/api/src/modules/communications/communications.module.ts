import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { ApplicationsModule } from '../applications';
import { AuthModule } from '../auth';
import { CandidatesModule } from '../candidates';
import { FilesModule } from '../files';
import { IamModule } from '../iam';
import { JobsModule } from '../jobs';
import { NotificationsModule } from '../notifications';
import { OrganizationsModule } from '../organizations';
import { CommunicationsController } from './api/communications.controller';
import {
  CandidateConversationsController,
  InternalConversationsController,
} from './api/conversations.controller';
import { ConversationsUseCase } from './application/conversations.usecase';
import { MessageLogUseCase } from './application/message-log.usecase';
import { SendMessagesUseCase } from './application/send-messages.usecase';
import { TemplatesUseCase } from './application/templates.usecase';
import { CommunicationsRepository } from './infra/communications.repository';

/**
 * Communications (FR-REC-14, FR-ADM-07, FR-CAN-14): message templates, sending them to
 * candidates, the log of what was sent, and conversations between candidates and our team. Delivery is the worker's; applications, candidates and preferences are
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
    FilesModule,
  ],
  controllers: [
    CommunicationsController,
    CandidateConversationsController,
    InternalConversationsController,
  ],
  providers: [
    CommunicationsRepository,
    TemplatesUseCase,
    SendMessagesUseCase,
    MessageLogUseCase,
    ConversationsUseCase,
  ],
})
export class CommunicationsModule {}
