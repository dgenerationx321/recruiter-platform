import { Injectable } from '@nestjs/common';
import type {
  MasterItem,
  MasterType,
  ReasonCategory,
  UpdateMasterRequest,
} from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { MasterErrors } from '../domain/master-errors';
import { slugFor } from '../domain/master-rules';
import { MasterLookupCache } from '../infra/master-lookup.cache';
import { type MasterWrite, MastersRepository } from '../infra/masters.repository';
import { auditView, toMasterItem } from './master-mapper';
import { StateResolver } from './state-resolver';

/**
 * FR-ADM-05: rename, re-alias, reorder, (de)activate, or move a city to another state. Rows are
 * never deleted because jobs and profiles keep pointing at them; deactivating hides them from
 * pickers (and a deactivated state hides its cities).
 */
@Injectable()
export class UpdateMasterUseCase {
  constructor(
    private readonly repository: MastersRepository,
    private readonly states: StateResolver,
    private readonly cache: MasterLookupCache,
    private readonly audit: AuditService,
  ) {}

  async execute(type: MasterType, rawId: string, input: UpdateMasterRequest): Promise<MasterItem> {
    const actor = RequestContext.requireActor();
    const id = BigInt(rawId);
    const before = await this.repository.find(type, id);
    if (!before) throw MasterErrors.notFound(type);

    const isCity = type === 'locations' && before.kind === 'city';
    const isState = type === 'locations' && before.kind === 'state';
    if (input.parentId !== undefined && !isCity) {
      throw MasterErrors.invalidField('parentId', 'Only a city can move to another state');
    }
    if (input.stateCode !== undefined && !isState) {
      throw MasterErrors.invalidField('stateCode', 'Only states have a GST state code');
    }

    const state = input.parentId ? await this.states.require(input.parentId) : before.parent;
    const changes: MasterWrite = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.aliases !== undefined ? { aliases: input.aliases } : {}),
      ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      ...(input.parentId !== undefined && state ? { parentId: state.id } : {}),
      ...(input.stateCode !== undefined ? { stateCode: input.stateCode } : {}),
    };
    if (input.name !== undefined || input.parentId !== undefined) {
      const slug = slugFor(input.name ?? before.name, isCity ? state?.name : undefined);
      if (slug !== before.slug) {
        const clash = await this.repository.findBySlug(
          type,
          slug,
          before.category as ReasonCategory,
        );
        if (clash && clash.id !== id) throw MasterErrors.duplicate(type, input.name ?? before.name);
        changes.slug = slug;
      }
    }

    let row;
    try {
      row = await this.repository.transaction(async (tx) => {
        const saved = await this.repository.update(
          type,
          id,
          input.version,
          { ...changes, updatedBy: actor.userId },
          tx,
        );
        if (!saved) throw MasterErrors.versionConflict();
        const after = await this.repository.find(type, id, tx);
        if (!after) throw MasterErrors.notFound(type);
        await this.audit.record(
          {
            action: 'masters.master.updated',
            entityType: 'master',
            entityId: `${type}:${id}`,
            before: { type, ...auditView(before) },
            after: { type, ...auditView(after) },
          },
          tx,
        );
        return after;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw MasterErrors.duplicate(type, input.name ?? before.name);
      }
      throw error;
    }
    await this.cache.invalidate(type);
    return toMasterItem(type, row);
  }
}
