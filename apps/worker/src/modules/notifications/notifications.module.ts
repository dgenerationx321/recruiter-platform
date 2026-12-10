import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { QUEUES } from '@recruit/contracts';
import { NotificationsProcessor } from './api/notifications.processor';
import { DeliverAuthMessageUseCase } from './application/deliver-auth-message.usecase';
import { DeliverMessageUseCase } from './application/deliver-message.usecase';
import { NotifyUseCase } from './application/notify.usecase';
import { RemindersService } from './application/reminders.service';
import { EmailSender } from './infra/email.sender';
import { NotifyRepository } from './infra/notify-repository';
import { LogSmsSender, SMS_SENDER } from './infra/sms.sender';
import { LogWhatsAppSender, WHATSAPP_SENDER } from './infra/whatsapp.sender';

/**
 * Email, WhatsApp, SMS and in-app delivery (FR-PLT-02, FR-CAN-09, FR-REC-14): activity
 * notifications that honour people's channel choices, and messages recruiters send.
 */
@Module({
  imports: [BullModule.registerQueue({ name: QUEUES.notifications })],
  providers: [
    EmailSender,
    { provide: SMS_SENDER, useClass: LogSmsSender },
    { provide: WHATSAPP_SENDER, useClass: LogWhatsAppSender },
    DeliverMessageUseCase,
    DeliverAuthMessageUseCase,
    NotifyRepository,
    NotifyUseCase,
    RemindersService,
    NotificationsProcessor,
  ],
})
export class NotificationsModule {}
