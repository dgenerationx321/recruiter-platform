import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CommonErrorCode,
  type ConvertLeadRequest,
  type CreateLeadRequest,
  LEAD_STAGES,
  type LeadBoard,
  type LeadDetail,
  type LeadItem,
  type LeadListQuery,
  type LeadNoteRequest,
  type LeadSource,
  type LeadStage,
  newId,
  type PersonRef,
  type PublicLeadRequest,
  type UpdateLeadRequest,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { AppError, RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { RateLimiter } from '../../../infra/rate-limiter';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { currentScope, PermissionService } from '../../iam';
import { ClientDirectory, CreateOrgUseCase } from '../../organizations';
import { LeadErrors } from '../domain/lead-errors';
import { canEditLead, canMoveLead } from '../domain/lead-rules';
import { type LeadRow, LeadsRepository, type LeadWithNotes } from '../infra/leads.repository';

const OWNER_ROLES = ['bd', 'super_admin'];
const iso = (d: Date) => d.toISOString();
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * FR-BD-01 / FR-BD-02: employer leads from the "Hire with us" form or entered by BD, worked
 * through New → Contacted → Proposal, and won by converting them into a client organization.
 */
@Injectable()
export class LeadsUseCase {
  constructor(
    private readonly repository: LeadsRepository,
    private readonly users: UserDirectory,
    private readonly permissions: PermissionService,
    private readonly clients: ClientDirectory,
    private readonly createOrg: CreateOrgUseCase,
    private readonly limiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  /** The public form. Always answers the same, so bots learn nothing from it. */
  async capture(input: PublicLeadRequest): Promise<void> {
    if (input.website) return; // honeypot filled: a bot
    const ip = RequestContext.current()?.ip ?? 'unknown';
    const perIp = await this.limiter.hit('lead_ip', ip, 5, 3_600);
    if (!perIp.allowed) throw LeadErrors.tooMany(perIp.retryAfterSeconds);
    const perEmail = await this.limiter.hit('lead_email', input.email, 3, 86_400);
    if (!perEmail.allowed) return;

    const existing = await this.repository.openByEmail(input.email);
    if (existing) {
      await this.repository.db.leadNote.create({
        data: {
          id: newId(),
          leadId: existing.id,
          authorId: null,
          body: `Sent the "Hire with us" form again.${input.hiringNeeds ? `\n\n${input.hiringNeeds}` : ''}`,
        },
      });
      await this.repository.db.lead.update({
        where: { id: existing.id },
        data: { updatedAt: new Date() },
      });
      return;
    }
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await tx.lead.create({
        data: {
          id,
          orgId: await this.clients.platformOrgId(),
          companyName: input.companyName,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          city: input.city,
          openings: input.openings,
          hiringNeeds: input.hiringNeeds,
          source: 'website',
        },
      });
      await this.audit.record(
        {
          action: 'leads.lead.captured',
          entityType: 'lead',
          entityId: id,
          after: { source: 'website' },
        },
        tx,
      );
      await this.leadEvent(tx, 'lead.created', id);
    });
  }

  async create(input: CreateLeadRequest): Promise<LeadDetail> {
    const { userId } = RequestContext.requireActor();
    const ownerId = input.ownerId ?? userId;
    if (ownerId !== userId && currentScope('leads.lead.manage') !== 'all')
      throw LeadErrors.forbidden();
    await this.assertOwner(ownerId);
    const id = newId();
    await this.repository.transaction(async (tx) => {
      await tx.lead.create({
        data: {
          id,
          orgId: await this.clients.platformOrgId(),
          companyName: input.companyName,
          contactName: input.contactName,
          email: input.email,
          phone: input.phone,
          city: input.city,
          openings: input.openings,
          hiringNeeds: input.hiringNeeds,
          source: input.source,
          ownerId,
          createdBy: userId,
          updatedBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'leads.lead.created',
          entityType: 'lead',
          entityId: id,
          after: { source: input.source, ownerId },
        },
        tx,
      );
      await this.leadEvent(tx, 'lead.created', id);
    });
    return this.get(id);
  }

  async board(query: LeadListQuery): Promise<LeadBoard> {
    const { userId } = RequestContext.requireActor();
    const where: Prisma.LeadWhereInput = {
      ...(query.mine ? { ownerId: userId } : {}),
      ...(query.q
        ? {
            OR: [
              { companyName: { contains: query.q } },
              { contactName: { contains: query.q } },
              { email: { contains: query.q } },
            ],
          }
        : {}),
    };
    const [rows, counts] = await Promise.all([
      this.repository.list({ ...where, ...(query.stage ? { stage: query.stage } : {}) }),
      this.repository.counts(where),
    ]);
    const people = await this.users.findMany(
      rows.map((r) => r.ownerId).filter((x): x is string => !!x),
    );
    return {
      items: rows.map((r) => toItem(r, people)),
      counts: Object.fromEntries(LEAD_STAGES.map((s) => [s, counts.get(s) ?? 0])) as Record<
        LeadStage,
        number
      >,
    };
  }

  async get(id: string): Promise<LeadDetail> {
    const row = await this.repository.find(id);
    if (!row) throw LeadErrors.notFound();
    const people = await this.users.findMany(
      [row.ownerId, ...row.notes.map((n) => n.authorId)].filter((x): x is string => !!x),
    );
    return {
      ...toItem(row, people),
      notes: row.notes.map((n) => ({
        id: n.id,
        body: n.body,
        author: n.authorId ? ref(people.get(n.authorId)) : null,
        createdAt: iso(n.createdAt),
      })),
    };
  }

  async update(id: string, input: UpdateLeadRequest): Promise<LeadDetail> {
    const row = await this.editable(id);
    const { userId } = RequestContext.requireActor();
    const data: Prisma.LeadUncheckedUpdateManyInput = { updatedBy: userId };
    if (input.stage !== undefined) {
      if (!canMoveLead(row.stage as LeadStage, input.stage)) {
        throw LeadErrors.notNow(
          row.stage === 'won' ? 'This lead is already a client' : 'Convert the lead to win it',
        );
      }
      data.stage = input.stage;
      data.lostReason = input.stage === 'lost' ? (input.lostReason ?? null) : null;
    }
    if (input.ownerId !== undefined) {
      if (input.ownerId !== userId && currentScope('leads.lead.manage') !== 'all')
        throw LeadErrors.forbidden();
      if (input.ownerId) await this.assertOwner(input.ownerId);
      data.ownerId = input.ownerId;
    }
    if (input.nextFollowUpOn !== undefined) {
      data.nextFollowUpOn = input.nextFollowUpOn
        ? new Date(`${input.nextFollowUpOn}T00:00:00.000Z`)
        : null;
    }
    await this.repository.transaction(async (tx) => {
      const { count } = await tx.lead.updateMany({
        where: { id, version: input.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count !== 1) throw LeadErrors.changed();
      await this.audit.record(
        {
          action: 'leads.lead.updated',
          entityType: 'lead',
          entityId: id,
          before: { stage: row.stage, ownerId: row.ownerId },
          after: { stage: data.stage ?? row.stage, ownerId: data.ownerId ?? row.ownerId },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'lead.updated',
        aggregateType: 'lead',
        aggregateId: id,
        payload: { v: 1, leadId: id, stageFrom: row.stage },
      });
    });
    return this.get(id);
  }

  async addNote(id: string, input: LeadNoteRequest): Promise<LeadDetail> {
    await this.editable(id);
    const { userId } = RequestContext.requireActor();
    await this.repository.db.leadNote.create({
      data: { id: newId(), leadId: id, authorId: userId, body: input.body },
    });
    await this.repository.db.lead.update({ where: { id }, data: { updatedAt: new Date() } });
    return this.get(id);
  }

  /** Won: create the client organization, then link it and close the lead. */
  async convert(id: string, input: ConvertLeadRequest): Promise<LeadDetail> {
    const row = await this.editable(id);
    if (currentScope('organizations.org.manage') !== 'all') {
      throw new AppError(
        CommonErrorCode.FORBIDDEN,
        'Only people who add clients can convert a lead',
        {
          status: HttpStatus.FORBIDDEN,
          details: { permission: 'organizations.org.manage' },
        },
      );
    }
    if (row.stage === 'won' || row.convertedOrgId)
      throw LeadErrors.notNow('This lead is already a client');
    if (row.version !== input.version) throw LeadErrors.changed();
    const { version: _version, ...org } = input;
    const created = await this.createOrg.execute(org);
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      const { count } = await tx.lead.updateMany({
        where: { id, version: input.version },
        data: {
          stage: 'won',
          convertedOrgId: created.id,
          lostReason: null,
          updatedBy: userId,
          version: { increment: 1 },
        },
      });
      if (count !== 1) throw LeadErrors.changed();
      await this.audit.record(
        {
          action: 'leads.lead.converted',
          entityType: 'lead',
          entityId: id,
          after: { orgId: created.id },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'lead.converted',
        aggregateType: 'lead',
        aggregateId: id,
        payload: { v: 1, leadId: id, clientOrgId: created.id },
      });
    });
    return this.get(id);
  }

  /** For CRM webhooks (FR-BD-03). */
  private leadEvent(tx: Prisma.TransactionClient, type: 'lead.created', leadId: string) {
    return this.outbox.enqueue(tx, {
      type,
      aggregateType: 'lead',
      aggregateId: leadId,
      payload: { v: 1, leadId },
    });
  }

  /** People a lead can be assigned to. */
  async owners(): Promise<PersonRef[]> {
    const rows = await this.users.internalWithRoles(OWNER_ROLES, { limit: 200 });
    return rows
      .filter((u) => u.status === 'active')
      .map((u) => ({ id: u.id, fullName: u.fullName, email: u.email }));
  }

  private async editable(id: string): Promise<LeadWithNotes> {
    const row = await this.repository.find(id);
    if (!row) throw LeadErrors.notFound();
    const { userId } = RequestContext.requireActor();
    if (!canEditLead(currentScope('leads.lead.manage'), row.ownerId, userId))
      throw LeadErrors.forbidden();
    return row;
  }

  private async assertOwner(userId: string): Promise<void> {
    const user = (await this.users.findMany([userId])).get(userId);
    if (!user || user.userType !== 'internal' || user.status !== 'active')
      throw LeadErrors.badOwner();
    const held = await this.permissions.permissionsFor(userId);
    if (!held['leads.lead.manage']) throw LeadErrors.badOwner();
  }
}

function ref(u: PersonRef | undefined): { id: string; name: string } | null {
  return u ? { id: u.id, name: u.fullName ?? u.email ?? 'Someone' } : null;
}

function toItem(r: LeadRow, people: Map<string, PersonRef>): LeadItem {
  return {
    id: r.id,
    companyName: r.companyName,
    contactName: r.contactName,
    email: r.email,
    phone: r.phone,
    city: r.city,
    openings: r.openings,
    hiringNeeds: r.hiringNeeds,
    source: r.source as LeadSource,
    stage: r.stage as LeadStage,
    owner: r.ownerId ? ref(people.get(r.ownerId)) : null,
    nextFollowUpOn: day(r.nextFollowUpOn),
    lostReason: r.lostReason,
    convertedOrgId: r.convertedOrgId,
    createdAt: iso(r.createdAt),
    updatedAt: iso(r.updatedAt),
    version: r.version,
  };
}
