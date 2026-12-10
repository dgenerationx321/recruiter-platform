import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  newId,
  type PartnerLead,
  type PartnerLeadRequest,
  type PartnerListQuery,
  type PartnerPage,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { afterCursor, encodePartnerCursor, type PartnerCaller } from '../../integrations';
import { ClientDirectory } from '../../organizations';
import { type LeadRow, LeadsRepository } from '../infra/leads.repository';

const badCursor = () =>
  new AppError(CommonErrorCode.VALIDATION_FAILED, 'The cursor is not valid', {
    status: HttpStatus.BAD_REQUEST,
    details: { issues: [{ path: 'cursor', message: 'Start again without a cursor' }] },
  });

export function toPartnerLead(l: LeadRow): PartnerLead {
  return {
    id: l.id,
    companyName: l.companyName,
    contactName: l.contactName,
    email: l.email,
    phone: l.phone,
    city: l.city,
    openings: l.openings,
    hiringNeeds: l.hiringNeeds,
    source: l.source,
    stage: l.stage,
    lostReason: l.lostReason,
    clientId: l.convertedOrgId,
    createdAt: l.createdAt.toISOString(),
    updatedAt: l.updatedAt.toISOString(),
  };
}

/**
 * FR-BD-03, FR-PLT-09: a CRM keeps its leads in step with ours. It reads what changed since its
 * last sync and pushes leads it found; a lead already open under the same email gets a note
 * instead of a duplicate.
 */
@Injectable()
export class PartnerLeadsUseCase {
  constructor(
    private readonly repository: LeadsRepository,
    private readonly clients: ClientDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  async list(query: PartnerListQuery): Promise<PartnerPage<PartnerLead>> {
    const after = afterCursor(query);
    if (!after) throw badCursor();
    const rows = await this.repository.db.lead.findMany({
      where: { orgId: await this.clients.platformOrgId(), deletedAt: null, ...after },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map(toPartnerLead),
      nextCursor:
        rows.length > query.limit && last ? encodePartnerCursor(last.updatedAt, last.id) : null,
    };
  }

  async get(id: string): Promise<PartnerLead> {
    const row = await this.repository.db.lead.findFirst({
      where: { id, orgId: await this.clients.platformOrgId(), deletedAt: null },
    });
    if (!row) {
      throw new AppError(CommonErrorCode.NOT_FOUND, 'Lead not found', {
        status: HttpStatus.NOT_FOUND,
      });
    }
    return toPartnerLead(row);
  }

  async create(
    input: PartnerLeadRequest,
    caller: PartnerCaller,
  ): Promise<{ lead: PartnerLead; created: boolean }> {
    const existing = await this.repository.openByEmail(input.email);
    if (existing) {
      await this.repository.transaction(async (tx) => {
        await tx.leadNote.create({
          data: {
            id: newId(),
            leadId: existing.id,
            authorId: null,
            body: `Sent again by ${caller.name} (API).${input.hiringNeeds ? `\n\n${input.hiringNeeds}` : ''}`,
          },
        });
        await tx.lead.update({ where: { id: existing.id }, data: { updatedAt: new Date() } });
      });
      return { lead: await this.get(existing.id), created: false };
    }
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await tx.lead.create({
        data: {
          id,
          orgId: caller.orgId,
          companyName: input.companyName,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          city: input.city,
          openings: input.openings,
          hiringNeeds: input.hiringNeeds,
          source: 'partner',
        },
      });
      await this.audit.record(
        {
          action: 'leads.lead.created',
          entityType: 'lead',
          entityId: id,
          orgId: caller.orgId,
          actorId: null,
          actorType: 'system',
          after: { source: 'partner', apiKeyId: caller.keyId, apiKey: caller.name },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'lead.created',
        aggregateType: 'lead',
        aggregateId: id,
        payload: { v: 1, leadId: id },
      });
    });
    return { lead: await this.get(id), created: true };
  }
}
