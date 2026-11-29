import { Injectable } from '@nestjs/common';
import { TeamsRepository } from '../infra/teams.repository';

/** Team membership for "team"-scoped queries in other modules. */
@Injectable()
export class TeamDirectory {
  constructor(private readonly teams: TeamsRepository) {}

  /** The lead plus everyone in the teams they lead. */
  memberIdsLedBy(leadUserId: string): Promise<string[]> {
    return this.teams.memberIdsLedBy(leadUserId);
  }
}
