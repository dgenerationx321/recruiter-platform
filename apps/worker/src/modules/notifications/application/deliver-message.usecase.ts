import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OutboxJobData } from '@recruit/contracts';
import { EmailSender } from '../infra/email.sender';
import { NotifyRepository } from '../infra/notify-repository';
import { SMS_SENDER, type SmsSender } from '../infra/sms.sender';
import { WHATSAPP_SENDER, type WhatsAppSender } from '../infra/whatsapp.sender';
import { plainEmail } from '../templates/plain-email';

/**
 * FR-REC-14: delivers one message a person sent, on its channel, and records the result. A
 * message is sent once: a retried job finds it no longer queued and stops.
 */
@Injectable()
export class DeliverMessageUseCase {
  private readonly logger = new Logger(DeliverMessageUseCase.name);

  constructor(
    private readonly repository: NotifyRepository,
    private readonly email: EmailSender,
    @Inject(SMS_SENDER) private readonly sms: SmsSender,
    @Inject(WHATSAPP_SENDER) private readonly whatsapp: WhatsAppSender,
  ) {}

  async execute(job: OutboxJobData<'message.requested'>): Promise<'sent' | 'skipped'> {
    const message = await this.repository.message(job.payload.messageId);
    if (!message || message.status !== 'queued' || !message.toAddress) return 'skipped';
    // Claim it first so two workers never both send it.
    if (!(await this.repository.claimMessage(message.id))) return 'skipped';
    try {
      let providerId: string;
      if (message.channel === 'email') {
        providerId = await this.email.send(
          message.toAddress,
          plainEmail({
            subject: message.subject ?? 'A message from your recruiter',
            body: message.body,
          }),
          { Event: 'message' },
        );
      } else if (message.channel === 'whatsapp') {
        providerId = await this.whatsapp.send(message.toAddress, message.body);
      } else {
        await this.sms.send(message.toAddress, message.body);
        providerId = `sms-${message.id}`;
      }
      await this.repository.messageSent(message.id, providerId);
      return 'sent';
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.logger.warn({ messageId: message.id, error: text }, 'Message delivery failed');
      await this.repository.messageFailed(message.id, text.slice(0, 500));
      return 'skipped';
    }
  }
}
