import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { InjectEnv } from '@recruit/server-core';
import nodemailer, { type Transporter } from 'nodemailer';
import type { WorkerEnv } from '../../../config/env';
import type { EmailContent } from '../templates/layout';

/** SMTP delivery (Mailpit locally; SES or SendGrid SMTP in staging/production). */
@Injectable()
export class EmailSender implements OnApplicationShutdown {
  private readonly transport: Transporter;

  constructor(@InjectEnv() private readonly env: WorkerEnv) {
    this.transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD ?? '' } } : {}),
      pool: true,
      maxConnections: 3,
    });
  }

  async send(
    to: string,
    content: EmailContent,
    tags: Record<string, string> = {},
  ): Promise<string> {
    const info = await this.transport.sendMail({
      from: this.env.SMTP_FROM,
      to,
      subject: content.subject,
      html: content.html,
      text: content.text,
      headers: Object.fromEntries(Object.entries(tags).map(([k, v]) => [`X-Recruit-${k}`, v])),
    });
    return String(info.messageId);
  }

  onApplicationShutdown(): void {
    this.transport.close();
  }
}
