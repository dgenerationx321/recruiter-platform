import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CommonErrorCode, type PermissionCode, type Scope } from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { PermissionService } from '../application/permission.service';
import { allows } from '../domain/permission-resolution';
import { PERMISSION_KEY, type PermissionRequirement } from './require-permission.decorator';

/**
 * Runs after the auth guard. Loads the actor's permissions into the request context and
 * rejects with 403 when the route's @RequirePermission is not met.
 */
@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissions: PermissionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<PermissionRequirement | undefined>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!requirement) return true;

    const actor = RequestContext.actor();
    if (!actor) {
      throw new AppError(CommonErrorCode.UNAUTHENTICATED, 'Sign in to continue');
    }
    actor.permissions ??= await this.permissions.permissionsFor(actor.userId);

    if (!allows(actor.permissions, requirement.code, requirement.minScope)) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'You do not have access to this action', {
        status: HttpStatus.FORBIDDEN,
        details: { permission: requirement.code },
      });
    }
    return true;
  }
}

/** Scope the signed-in user holds for `code` on this request (after PermissionGuard ran). */
export function currentScope(code: PermissionCode): Scope | undefined {
  return RequestContext.actor()?.permissions?.[code];
}
