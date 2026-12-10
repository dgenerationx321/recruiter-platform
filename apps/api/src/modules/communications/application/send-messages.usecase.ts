import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type MessageChannel,
  type MessageSkipReason,
  newId,
  renderTemplate,
  type SendMessagesRequest,
  type SendMessagesResult,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AppError, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { ApplicationDirectory } from '../../applications';
import { UserDirectory } from '../../auth';
import { CandidateDirectory } from '../../candidates';
import { JobGate } from '../../jobs';
import { NotificationPreferences } from '../../notifications';
import { ClientDirectory } from '../../organizations';
import { CommunicationsRepository } from '../infra/communications.repository';

const forbidden = () =>
  new AppError(CommonErrorCode.FORBIDDEN, 'You cannot message candidates on this job', {
    status: HttpStatus.FORBIDDEN,
  });

/**
 * FR-REC-14: one template to many candidates on a job. Each message is filled in for its
 * candidate and stored as sent; the worker delivers it. A candidate without an address for the
 * channel, or who turned the channel off, is skipped and told back to the sender.
 */
@Injectable()
export class SendMessagesUseCase {
  constructor(
    private readonly repository: CommunicationsRepository,
    private readonly clients: ClientDirectory,
    private readonly jobs: JobGate,
    private readonly applications: ApplicationDirectory,
    private readonly candidates: CandidateDirectory,
    private readonly preferences: NotificationPreferences,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async execute(jobId: string, input: SendMessagesRequest): Promise<SendMessagesResult> {
    const { userId } = RequestContext.requireActor();
    const job = await this.jobs.forInternal(jobId, 'applications.application.read');
    if (!(await this.jobs.allows(job, 'communications.message.send'))) throw forbidden();
    const orgId = await this.clients.platformOrgId();
    const template = await this.repository.template(orgId, input.templateId);
    if (!template?.isActive) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Choose an active template', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'templateId', message: 'Choose an active template' }] },
      });
    }
    const channel = template.channel as MessageChannel;
    const apps = await this.applications.onJob(job.id, input.applicationIds);
    const contacts = await this.candidates.contacts(apps.map((a) => a.candidateId));
    const prefs = await this.preferences.forUsers(
      [...contacts.values()].flatMap((c) => (c.userId ? [c.userId] : [])),
    );
    const sender = (await this.people.findMany([userId])).get(userId);
    const byId = new Map(apps.map((a) => [a.id, a]));

    const skipped: SendMessagesResult['skipped'] = [];
    const rows: Prisma.MessageCreateManyInput[] = [];
    for (const applicationId of input.applicationIds) {
      const app = byId.get(applicationId);
      const contact = app ? contacts.get(app.candidateId) : undefined;
      const skip = (reason: MessageSkipReason) => skipped.push({ applicationId, reason });
      if (!app || !contact) {
        skip('not_found');
        continue;
      }
      if (app.status !== 'active' && app.status !== 'on_hold') {
        skip('closed');
        continue;
      }
      const to = channel === 'email' ? contact.email : contact.phone;
      if (!to) {
        skip('no_address');
        continue;
      }
      if (contact.userId && prefs.get(contact.userId)?.[channel] === false) {
        skip('opted_out');
        continue;
      }
      const values = {
        first_name: contact.fullName?.split(/\s+/)[0] ?? 'there',
        candidate_name: contact.fullName ?? '',
        job_title: job.title,
        company: job.publicCompany ?? 'our client',
        recruiter_name: sender?.fullName ?? 'Your recruiter',
      };
      rows.push({
        id: newId(),
        orgId,
        channel,
        templateId: template.id,
        candidateId: app.candidateId,
        applicationId: app.id,
        toAddress: to,
        subject: template.subject ? renderTemplate(template.subject, values) : null,
        body: renderTemplate(template.body, values),
        sentBy: userId,
      });
    }

    if (rows.length > 0) {
      await this.repository.transaction(async (tx) => {
        await this.repository.addMessages(rows, tx);
        for (const row of rows) {
          await this.outbox.enqueue(tx, {
            type: 'message.requested',
            aggregateType: 'message',
            aggregateId: row.id,
            payload: { v: 1, messageId: row.id },
          });
        }
        await this.audit.record(
          {
            action: 'communications.messages.sent',
            entityType: 'job',
            entityId: job.id,
            orgId,
            after: { templateId: template.id, channel, count: rows.length },
          },
          tx,
        );
      });
    }
    return {
      queued: rows.map((r) => r.applicationId as string),
      skipped,
    };
  }
}
