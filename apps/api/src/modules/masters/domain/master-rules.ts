import {
  citySlug,
  type LocationKind,
  type MasterType,
  masterSlug,
  type ReasonCategory,
} from '@recruit/contracts';

/** The type-specific fields a create request may carry. */
export interface MasterShapeInput {
  kind?: LocationKind | undefined;
  parentId?: string | undefined;
  stateCode?: string | undefined;
  category?: ReasonCategory | undefined;
}

export interface FieldProblem {
  path: string;
  message: string;
}

/**
 * Which extra fields each type needs (FR-ADM-05): locations are a state → city tree, reason codes
 * belong to one category, and the other types take none. Pure, so the rules are unit-tested.
 */
export function checkMasterShape(type: MasterType, input: MasterShapeInput): FieldProblem | null {
  const locationFields = input.kind ?? input.parentId ?? input.stateCode;
  if (type !== 'locations' && locationFields !== undefined) {
    return { path: 'kind', message: 'Only locations have a kind, state or state code' };
  }
  if (type !== 'reason-codes' && input.category !== undefined) {
    return { path: 'category', message: 'Only reason codes have a category' };
  }

  if (type === 'reason-codes' && input.category === undefined) {
    return { path: 'category', message: 'Choose a category' };
  }
  if (type === 'locations') {
    if (input.kind === undefined) return { path: 'kind', message: 'Choose state or city' };
    if (input.kind === 'state' && input.parentId !== undefined) {
      return { path: 'parentId', message: 'A state cannot sit inside another location' };
    }
    if (input.kind === 'city' && input.parentId === undefined) {
      return { path: 'parentId', message: 'Choose the state this city is in' };
    }
    if (input.kind === 'city' && input.stateCode !== undefined) {
      return { path: 'stateCode', message: 'Only states have a GST state code' };
    }
  }
  return null;
}

/** Unique key of a row; a city's includes its state. */
export function slugFor(name: string, stateName?: string): string {
  return stateName ? citySlug(name, stateName) : masterSlug(name);
}
