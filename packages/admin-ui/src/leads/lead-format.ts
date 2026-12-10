import type { LeadStage } from '@recruit/contracts';

export const LEAD_TONE: Record<LeadStage, 'neutral' | 'brand' | 'accent' | 'success' | 'danger'> = {
  new: 'brand',
  contacted: 'accent',
  proposal: 'accent',
  won: 'success',
  lost: 'neutral',
};
