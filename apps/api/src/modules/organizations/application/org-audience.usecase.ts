import { Injectable } from '@nestjs/common';
import type { UserAudience } from '../../auth';
import { OrgErrors } from '../domain/org-errors';
import { GetOrgUseCase } from './get-org.usecase';

/**
 * Resolves "the users of client X" for the admin screens after checking the caller may see the
 * client. With `forInvite`, archived clients are refused: nobody new should join them.
 */
@Injectable()
export class OrgAudienceUseCase {
  constructor(private readonly getOrg: GetOrgUseCase) {}

  async execute(orgId: string, options: { forInvite?: boolean } = {}): Promise<UserAudience> {
    const org = await this.getOrg.load(orgId);
    if (options.forInvite && org.status === 'archived') throw OrgErrors.archived();
    return { userType: 'client', orgId: org.id };
  }
}
