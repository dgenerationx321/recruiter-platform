import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode, type PermissionCode } from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { currentScope } from '../../iam';
import { ClientDirectory, TeamDirectory } from '../../organizations';
import { type JobRights, type JobScope, jobInScope, type ScopedJob } from '../domain/job-policy';

/** Which portal the request came through; decides the response shape and what may change. */
export type JobAudience = 'internal' | 'client';

const RIGHTS: Record<'create' | 'update' | 'approve' | 'assign', PermissionCode> = {
  create: 'jobs.job.create',
  update: 'jobs.job.update',
  approve: 'jobs.job.approve',
  assign: 'jobs.assignment.manage',
};

/**
 * Turns the caller's permission scopes into job scopes (docs/lld-api.md §11.4) and per-job
 * rights. Scopes are resolved once per request.
 */
@Injectable()
export class JobAccess {
  private readonly cache = new WeakMap<object, Map<PermissionCode, Promise<JobScope | null>>>();

  constructor(
    private readonly teams: TeamDirectory,
    private readonly clients: ClientDirectory,
  ) {}

  /** The signed-in actor, who must belong to the portal's audience. */
  actor(audience: JobAudience): RequestActor {
    const actor = RequestContext.requireActor();
    const ok =
      audience === 'client'
        ? actor.userType === 'client' && actor.orgId !== null
        : actor.userType === 'internal';
    if (!ok) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This portal is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return actor;
  }

  /** The recruiting agency's org, which owns every job row. */
  tenantId(): Promise<string> {
    return this.clients.platformOrgId();
  }

  scopeFor(code: PermissionCode): Promise<JobScope | null> {
    const store = RequestContext.current() ?? {};
    let perRequest = this.cache.get(store);
    if (!perRequest) {
      perRequest = new Map();
      this.cache.set(store, perRequest);
    }
    let scope = perRequest.get(code);
    if (!scope) {
      scope = this.resolve(code);
      perRequest.set(code, scope);
    }
    return scope;
  }

  async rightsFor(job: ScopedJob, audience: JobAudience): Promise<JobRights> {
    const actor = this.actor(audience);
    const [create, update, approve, assign] = await Promise.all(
      Object.values(RIGHTS).map(async (code) => jobInScope(await this.scopeFor(code), job)),
    );
    return {
      kind: audience,
      userId: actor.userId,
      create: Boolean(create),
      update: Boolean(update),
      approve: Boolean(approve),
      assign: Boolean(assign),
    };
  }

  private async resolve(code: PermissionCode): Promise<JobScope | null> {
    const actor = RequestContext.requireActor();
    const scope = currentScope(code);
    if (!scope) return null;
    if (actor.userType === 'client') {
      return actor.orgId ? { kind: 'client', clientOrgId: actor.orgId } : null;
    }
    if (actor.userType !== 'internal') return null;
    if (scope === 'all' || scope === 'org') return { kind: 'all' };
    const userIds =
      scope === 'team' ? await this.teams.memberIdsLedBy(actor.userId) : [actor.userId];
    return { kind: 'people', userIds, clientIds: await this.clients.idsManagedBy(userIds) };
  }
}
