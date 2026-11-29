import { Injectable } from '@nestjs/common';
import { type OrgDetail, type UpdateOrgRequest } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { UserDirectory } from '../../auth';
import { OrgErrors } from '../domain/org-errors';
import { OrganizationsRepository } from '../infra/organizations.repository';
import { GetOrgUseCase } from './get-org.usecase';
import { orgSnapshot, toOrgDetail } from './org-mapper';
import { PeopleService } from './people.service';

/**
 * FR-ADM-01: edit a client's profile, account manager or status. Archiving ends every session
 * of the client's users and blocks further sign-in until the client is restored.
 */
@Injectable()
export class UpdateOrgUseCase {
  constructor(
    private readonly repository: OrganizationsRepository,
    private readonly getOrg: GetOrgUseCase,
    private readonly people: PeopleService,
    private readonly directory: UserDirectory,
    private readonly audit: AuditService,
  ) {}

  async execute(id: string, input: UpdateOrgRequest): Promise<OrgDetail> {
    const actor = RequestContext.requireActor();
    const before = await this.getOrg.load(id);

    if (input.accountManagerId) {
      await this.people.assertInternalWithRole(
        input.accountManagerId,
        'account_manager',
        'accountManagerId',
        'account manager',
      );
    }
    if (input.gstin && input.gstin !== before.gstin) {
      const taken = await this.repository.findByGstin(input.gstin);
      if (taken && taken.id !== id) throw OrgErrors.gstinTaken(taken.id);
    }

    const data: Prisma.OrganizationUncheckedUpdateManyInput = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
      ...(input.website !== undefined ? { website: input.website } : {}),
      ...(input.billingAddress !== undefined
        ? { billingAddress: input.billingAddress ?? Prisma.DbNull }
        : {}),
      ...(input.accountManagerId !== undefined ? { accountManagerId: input.accountManagerId } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
      updatedBy: actor.userId,
    };

    const after = await this.repository.transaction(async (tx) => {
      if (!(await this.repository.updateIfVersion(id, input.version, data, tx))) {
        throw OrgErrors.versionConflict();
      }
      const updated = await this.repository.findClient(id, tx);
      if (!updated) throw OrgErrors.notFound();
      await this.audit.record(
        {
          action:
            input.status && input.status !== before.status
              ? `organizations.org.${input.status === 'archived' ? 'archived' : 'status_changed'}`
              : 'organizations.org.updated',
          entityType: 'organization',
          entityId: id,
          orgId: id,
          before: orgSnapshot(before),
          after: orgSnapshot(updated),
        },
        tx,
      );
      return updated;
    });

    if (after.status === 'archived' && before.status !== 'archived') {
      await this.directory.revokeOrgSessions(id, 'org_archived');
    }

    const [people, counts] = await Promise.all([
      this.people.lookup([after.accountManagerId]),
      this.directory.countByOrg([id]),
    ]);
    return toOrgDetail(after, people, counts);
  }
}
