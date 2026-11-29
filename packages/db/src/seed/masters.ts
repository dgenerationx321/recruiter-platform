import { citySlug, masterSlug, REASON_CATEGORIES } from '@recruit/contracts';
import type { Prisma } from '../generated/prisma/client';
import {
  CITIES,
  DESIGNATIONS,
  FUNCTIONAL_AREAS,
  INDUSTRIES,
  QUALIFICATIONS,
  REASON_CODES,
  SKILLS,
  STATES,
} from './masters-data';

type Entry = string | [name: string, aliases: string[]];

function row(entry: Entry, sortOrder = 0) {
  const [name, aliases] = typeof entry === 'string' ? [entry, []] : entry;
  return { name, slug: masterSlug(name), aliases, sortOrder };
}

/**
 * Insert-only seed of the starter master data: rows already present (matched by their unique
 * slug) are skipped, so admin renames, aliases and deactivations survive every re-run.
 */
export async function seedMasters(tx: Prisma.TransactionClient): Promise<void> {
  const simple = { skipDuplicates: true } as const;
  await tx.skill.createMany({ data: SKILLS.map((entry) => row(entry)), ...simple });
  await tx.designation.createMany({ data: DESIGNATIONS.map((entry) => row(entry)), ...simple });
  await tx.industry.createMany({ data: INDUSTRIES.map((entry) => row(entry)), ...simple });
  await tx.functionalArea.createMany({
    data: FUNCTIONAL_AREAS.map((entry) => row(entry)),
    ...simple,
  });
  await tx.qualification.createMany({
    // Keep the education ladder in its natural order rather than alphabetical.
    data: QUALIFICATIONS.map((entry, index) => row(entry, index + 1)),
    ...simple,
  });

  await tx.location.createMany({
    data: STATES.map(([name, stateCode]) => ({ ...row(name), kind: 'state', stateCode })),
    ...simple,
  });
  const states = await tx.location.findMany({
    where: { kind: 'state' },
    select: { id: true, slug: true },
  });
  const stateIds = new Map(states.map((state) => [state.slug, state.id]));
  await tx.location.createMany({
    data: Object.entries(CITIES).flatMap(([state, cities]) => {
      const parentId = stateIds.get(masterSlug(state));
      if (parentId === undefined) throw new Error(`Unknown state ${state} in CITIES`);
      return cities.map((entry) => {
        const city = row(entry);
        return { ...city, slug: citySlug(city.name, state), kind: 'city', parentId };
      });
    }),
    ...simple,
  });

  await tx.reasonCode.createMany({
    data: REASON_CATEGORIES.flatMap((category) =>
      REASON_CODES[category].map((name, index) => ({ ...row(name, index + 1), category })),
    ),
    ...simple,
  });
}
