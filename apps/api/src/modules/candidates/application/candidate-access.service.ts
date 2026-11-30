import { HttpStatus, Injectable } from '@nestjs/common';
import { CommonErrorCode } from '@recruit/contracts';
import { AppError, type RequestActor, RequestContext } from '@recruit/server-core';
import { currentScope } from '../../iam';
import { ClientDirectory } from '../../organizations';

/** The candidate portal (own profile) or our workspace (the candidate database). */
export type CandidateAudience = 'candidate' | 'internal';

@Injectable()
export class CandidateAccess {
  constructor(private readonly clients: ClientDirectory) {}

  /** The signed-in actor, who must belong to the audience. */
  actor(audience: CandidateAudience): RequestActor {
    const actor = RequestContext.requireActor();
    if (actor.userType !== audience) {
      throw new AppError(CommonErrorCode.FORBIDDEN, 'This page is not available to you', {
        status: HttpStatus.FORBIDDEN,
      });
    }
    return actor;
  }

  /** The recruiting agency's org, which owns every candidate row. */
  tenantId(): Promise<string> {
    return this.clients.platformOrgId();
  }

  /** UI hints for a recruiter; the API checks the permission again on each call. */
  internalRights(): { edit: boolean; reveal: boolean } {
    return {
      edit: Boolean(currentScope('candidates.candidate.manage')),
      reveal: Boolean(currentScope('candidates.contact.reveal')),
    };
  }
}
