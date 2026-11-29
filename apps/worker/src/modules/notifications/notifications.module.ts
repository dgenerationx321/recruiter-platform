import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { NotificationsProcessor } from './api/notifications.processor';
import { DeliverAuthMessageUseCase } from './application/deliver-auth-message.usecase';
import { EmailSender } from './infra/email.sender';
import { LogSmsSender, SMS_SENDER } from './infra/sms.sender';

/** Email and SMS delivery (FR-PLT-02 groundwork). In-app and WhatsApp channels come later. */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.notifications })],
  providers: [
    EmailSender,
    { provide: SMS_SENDER, useClass: LogSmsSender },
    DeliverAuthMessageUseCase,
    NotificationsProcessor,
  ],
})
export class NotificationsModule {}
