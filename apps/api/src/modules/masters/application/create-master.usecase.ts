import { Injectable } from '@nestjs/common';
import type { CreateMasterRequest, MasterItem, MasterType } from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { MasterErrors } from '../domain/master-errors';
import { checkMasterShape, slugFor } from '../domain/master-rules';
import { MasterLookupCache } from '../infra/master-lookup.cache';
import { MastersRepository } from '../infra/masters.repository';
import { auditView, toMasterItem } from './master-mapper';
import { StateResolver } from './state-resolver';

/** FR-ADM-05: add a skill, designation, city, reason code, ... */
@Injectable()
export class CreateMasterUseCase {
  constructor(
    private readonly repository: MastersRepository,
    private readonly states: StateResolver,
    private readonly cache: MasterLookupCache,
    private readonly audit: AuditService,
  ) {}

  async execute(type: MasterType, input: CreateMasterRequest): Promise<MasterItem> {
    const actor = RequestContext.requireActor();
    const problem = checkMasterShape(type, input);
    if (problem) throw MasterErrors.invalidField(problem.path, problem.message);

    const state = input.parentId ? await this.states.require(input.parentId) : undefined;
    const slug = slugFor(input.name, state?.name);
    if (await this.repository.findBySlug(type, slug, input.category)) {
      throw MasterErrors.duplicate(type, input.name);
    }

    let row;
    try {
      row = await this.repository.transaction(async (tx) => {
        const created = await this.repository.create(
          type,
          {
            name: input.name,
            slug,
            aliases: input.aliases,
            sortOrder: input.sortOrder,
            ...(input.kind ? { kind: input.kind } : {}),
            ...(state ? { parentId: state.id } : {}),
            ...(input.stateCode ? { stateCode: input.stateCode } : {}),
            ...(input.category ? { category: input.category } : {}),
            createdBy: actor.userId,
          },
          tx,
        );
        await this.audit.record(
          {
            action: 'masters.master.created',
            entityType: 'master',
            entityId: `${type}:${created.id}`,
            after: { type, ...auditView(created) },
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      // Two admins adding the same name at once: the unique slug index decides.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw MasterErrors.duplicate(type, input.name);
      }
      throw error;
    }
    await this.cache.invalidate(type);
    return toMasterItem(type, row);
  }
}
