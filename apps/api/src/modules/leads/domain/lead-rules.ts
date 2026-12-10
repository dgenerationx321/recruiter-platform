import type { LeadStage, Scope } from '@recruit/contracts';

/** Anyone with "all" edits any lead; "own" edits leads they own, and can claim unowned ones. */
export function canEditLead(
  scope: Scope | undefined,
  ownerId: string | null,
  userId: string,
): boolean {
  if (!scope) return false;
  if (scope === 'all') return true;
  return ownerId === null || ownerId === userId;
}

/** Won and lost leads are closed; a lost lead can be reopened, a won one is a client now. */
export function canMoveLead(from: LeadStage, to: LeadStage): boolean {
  if (from === 'won') return false;
  if (to === 'won') return false;
  return from !== to;
}
