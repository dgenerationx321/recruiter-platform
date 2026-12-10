import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  maskAddress,
  type MessageChannel,
  type MessageItem,
  type MessageStatus,
  type PersonRef,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { ApplicationDirectory } from '../../applications';
import { UserDirectory } from '../../auth';
import { JobGate } from '../../jobs';
import { ClientDirectory } from '../../organizations';
import { CommunicationsRepository } from '../infra/communications.repository';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Application not found', {
    status: HttpStatus.NOT_FOUND,
  });

/** FR-REC-14: what was sent to a candidate about one application, with delivery status. */
@Injectable()
export class MessageLogUseCase {
  constructor(
    private readonly repository: CommunicationsRepository,
    private readonly clients: ClientDirectory,
    private readonly applications: ApplicationDirectory,
    private readonly jobs: JobGate,
    private readonly people: UserDirectory,
  ) {}

  async forApplication(applicationId: string): Promise<MessageItem[]> {
    const app = await this.applications.find(applicationId);
    if (!app) throw notFound();
    await this.jobs.forInternal(app.jobId, 'applications.application.read').catch(() => {
      throw notFound();
    });
    const rows = await this.repository.forApplication(await this.clients.platformOrgId(), app.id);
    const people = await this.people.findMany(rows.flatMap((r) => (r.sentBy ? [r.sentBy] : [])));
    const person = (id: string | null): PersonRef | null => {
      const u = id ? people.get(id) : undefined;
      return u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
    };
    return rows.map((r) => ({
      id: r.id,
      channel: r.channel as MessageChannel,
      templateName: r.template?.name ?? null,
      subject: r.subject,
      body: r.body,
      to: r.toAddress ? maskAddress(r.toAddress) : null,
      status: r.status as MessageStatus,
      error: r.error,
      sentBy: person(r.sentBy),
      createdAt: r.createdAt.toISOString(),
      sentAt: r.sentAt?.toISOString() ?? null,
    }));
  }
}
