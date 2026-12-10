import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type ListTemplatesQuery,
  type MessageChannel,
  type MessageTemplate,
  type MessageTemplateRequest,
  newId,
  type PersonRef,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { ClientDirectory } from '../../organizations';
import { CommunicationsRepository } from '../infra/communications.repository';

type Row = NonNullable<Awaited<ReturnType<CommunicationsRepository['template']>>>;

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Template not found', { status: HttpStatus.NOT_FOUND });

/** FR-ADM-07, FR-REC-14: the shared library of email, WhatsApp and SMS templates. */
@Injectable()
export class TemplatesUseCase {
  constructor(
    private readonly repository: CommunicationsRepository,
    private readonly clients: ClientDirectory,
    private readonly people: UserDirectory,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListTemplatesQuery): Promise<MessageTemplate[]> {
    const rows = await this.repository.templates(await this.clients.platformOrgId(), {
      channel: query.channel,
      includeArchived: query.includeArchived ?? false,
    });
    return this.views(rows);
  }

  async create(input: MessageTemplateRequest): Promise<MessageTemplate> {
    const { userId } = RequestContext.requireActor();
    const orgId = await this.clients.platformOrgId();
    const id = newId();
    const row = await this.repository.transaction(async (tx) => {
      const created = await this.repository.createTemplate(
        { id, orgId, ...input, createdBy: userId, updatedBy: userId },
        tx,
      );
      await this.audit.record(
        {
          action: 'communications.template.created',
          entityType: 'message_template',
          entityId: id,
          orgId,
          after: { name: input.name, channel: input.channel },
        },
        tx,
      );
      return created;
    });
    return (await this.views([row]))[0] as MessageTemplate;
  }

  async update(id: string, input: MessageTemplateRequest): Promise<MessageTemplate> {
    const { userId } = RequestContext.requireActor();
    const orgId = await this.clients.platformOrgId();
    const existing = await this.repository.template(orgId, id);
    if (!existing) throw notFound();
    if (existing.channel !== input.channel) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'A template keeps its channel', {
        status: HttpStatus.BAD_REQUEST,
        details: { issues: [{ path: 'channel', message: 'A template keeps its channel' }] },
      });
    }
    const row = await this.repository.transaction(async (tx) => {
      const saved = await this.repository.updateTemplate(
        id,
        { name: input.name, subject: input.subject, body: input.body, updatedBy: userId },
        tx,
      );
      await this.audit.record(
        {
          action: 'communications.template.updated',
          entityType: 'message_template',
          entityId: id,
          orgId,
          before: { name: existing.name, subject: existing.subject, body: existing.body },
          after: { name: input.name, subject: input.subject, body: input.body },
        },
        tx,
      );
      return saved;
    });
    return (await this.views([row]))[0] as MessageTemplate;
  }

  /** Archived templates stay on old messages but cannot be sent again. */
  async setActive(id: string, isActive: boolean): Promise<MessageTemplate> {
    const { userId } = RequestContext.requireActor();
    const orgId = await this.clients.platformOrgId();
    const existing = await this.repository.template(orgId, id);
    if (!existing) throw notFound();
    const row = await this.repository.updateTemplate(id, { isActive, updatedBy: userId });
    await this.audit.record({
      action: isActive ? 'communications.template.restored' : 'communications.template.archived',
      entityType: 'message_template',
      entityId: id,
      orgId,
    });
    return (await this.views([row]))[0] as MessageTemplate;
  }

  private async views(rows: Row[]): Promise<MessageTemplate[]> {
    const people = await this.people.findMany(
      rows.flatMap((r) => (r.updatedBy ? [r.updatedBy] : [])),
    );
    const person = (id: string | null): PersonRef | null => {
      const u = id ? people.get(id) : undefined;
      return u ? { id: u.id, fullName: u.fullName, email: u.email } : null;
    };
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      channel: r.channel as MessageChannel,
      subject: r.subject,
      body: r.body,
      isActive: r.isActive,
      updatedBy: person(r.updatedBy),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }
}
