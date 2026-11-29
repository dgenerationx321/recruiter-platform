import type { TeamListItem } from '@recruit/contracts';
import type { TeamRecord } from '../infra/teams.repository';
import { type PeopleService, toPerson } from './people.service';

export async function toTeamItems(
  teams: TeamRecord[],
  people: PeopleService,
): Promise<TeamListItem[]> {
  const ids = teams.flatMap((team) => [team.leadUserId, ...team.members.map((m) => m.userId)]);
  const found = await people.lookup(ids);
  return teams.map((team) => ({
    id: team.id,
    name: team.name,
    description: team.description,
    lead: team.leadUserId ? toPerson(found.get(team.leadUserId)) : null,
    members: team.members
      .map((m) => toPerson(found.get(m.userId)))
      .filter((p): p is NonNullable<typeof p> => p !== null),
    version: team.version,
    updatedAt: team.updatedAt.toISOString(),
  }));
}
