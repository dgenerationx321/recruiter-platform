import { Injectable } from '@nestjs/common';
import type { MeResponse } from '@recruit/contracts';
import { RequestContext } from '@recruit/server-core';
import { PermissionService } from '../../iam';
import { AuthErrors } from '../domain/auth-errors';
import { AuthRepository } from '../infra/auth.repository';
import { toAuthenticatedUser } from './session.service';

/** The signed-in user with roles and permissions; drives `useCan` in the portals. */
@Injectable()
export class GetMeUseCase {
  constructor(
    private readonly repository: AuthRepository,
    private readonly permissions: PermissionService,
  ) {}

  async execute(): Promise<MeResponse> {
    const actor = RequestContext.requireActor();
    const user = await this.repository.findUserById(actor.userId);
    if (!user || user.status !== 'active') throw AuthErrors.sessionExpired();

    const [permissions, roles] = await Promise.all([
      actor.permissions ?? this.permissions.permissionsFor(user.id),
      this.permissions.rolesFor([user.id]),
    ]);
    return {
      user: toAuthenticatedUser(user),
      roles: (roles.get(user.id) ?? []).map((role) => ({ key: role.key, name: role.name })),
      permissions,
      sessionId: actor.sessionId,
    };
  }
}
