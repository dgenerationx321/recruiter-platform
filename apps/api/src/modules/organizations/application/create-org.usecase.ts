import { Injectable } from '@nestjs/common';
import { type CreateOrgRequest, newId, type OrgDetail } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { OrgErrors } from '../domain/org-errors';
import { OrganizationsRepository } from '../infra/organizations.repository';
import { orgSnapshot, toOrgDetail } from './org-mapper';
import { PeopleService } from './people.service';

/** FR-ADM-01 / FR-CLI-01: add a client company. Users are invited separately. */
@Injectable()
export class CreateOrgUseCase {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly people: PeopleService,
    private readonly audit: AuditService,
  ) {}

  async execute(input: CreateOrgRequest): Promise<OrgDetail> {
    const actor = RequestContext.requireActor();
    if (input.accountManagerId) {
      await this.people.assertInternalWithRole(
        input.accountManagerId,
        'account_manager',
        'accountManagerId',
        'account manager',
      );
    }
    if (input.gstin) {
      const taken = await this.repository.findByGstin(input.gstin);
      if (taken) throw OrgErrors.gstinTaken(taken.id);
    }

    const org = await this.repository.transaction(async (tx) => {
      const created = await tx.organization.create({
        data: {
          id: newId(),
          type: 'client',
          name: input.name,
          legalName: input.legalName ?? null,
          gstin: input.gstin ?? null,
          website: input.website ?? null,
          ...(input.billingAddress ? { billingAddress: input.billingAddress } : {}),
          accountManagerId: input.accountManagerId ?? null,
          status: 'active',
          createdBy: actor.userId,
          updatedBy: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: 'organizations.org.created',
          entityType: 'organization',
          entityId: created.id,
          orgId: created.id,
          after: orgSnapshot(created),
        },
        tx,
      );
      return created;
    });

    return toOrgDetail(org, await this.people.lookup([org.accountManagerId]), new Map());
  }
}
