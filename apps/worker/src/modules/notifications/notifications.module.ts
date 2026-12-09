import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { NotificationsProcessor } from './api/notifications.processor';
import { DeliverAuthMessageUseCase } from './application/deliver-auth-message.usecase';
import { NotifyUseCase } from './application/notify.usecase';
import { EmailSender } from './infra/email.sender';
import { NotifyRepository } from './infra/notify-repository';
import { LogSmsSender, SMS_SENDER } from './infra/sms.sender';

/** Email, SMS and in-app delivery (FR-PLT-02). WhatsApp and user preferences come later. */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.notifications })],
  providers: [
    EmailSender,
    { provide: SMS_SENDER, useClass: LogSmsSender },
    DeliverAuthMessageUseCase,
    NotifyRepository,
    NotifyUseCase,
    NotificationsProcessor,
  ],
})
export class NotificationsModule {}
