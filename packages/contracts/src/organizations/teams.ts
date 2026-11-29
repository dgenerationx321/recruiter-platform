import { z } from 'zod';
import type { PersonRef } from './organizations';

const memberIds = z.array(z.string().length(26)).max(200);

export const CreateTeamRequestSchema = z.object({
  name: z.string().trim().min(2, 'Enter a team name').max(100),
  description: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.string().trim().max(500).optional(),
  ),
  leadUserId: z.string().length(26, 'Choose a team lead'),
  memberIds: memberIds.default([]),
});
export type CreateTeamRequest = z.infer<typeof CreateTeamRequestSchema>;

export const UpdateTeamRequestSchema = z.object({
  version: z.number().int().positive(),
  name: z.string().trim().min(2).max(100).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  leadUserId: z.string().length(26).optional(),
  memberIds: memberIds.optional(),
});
export type UpdateTeamRequest = z.infer<typeof UpdateTeamRequestSchema>;

export interface TeamListItem {
  id: string;
  name: string;
  description: string | null;
  lead: PersonRef | null;
  members: PersonRef[];
  version: number;
  updatedAt: string;
}
