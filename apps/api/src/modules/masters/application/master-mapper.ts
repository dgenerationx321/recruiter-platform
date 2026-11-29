import {
  type LocationKind,
  type MasterItem,
  type MasterOption,
  type MasterType,
  REASON_CATEGORY_LABEL,
  type ReasonCategory,
} from '@recruit/contracts';
import type { MasterRecord } from '../infra/masters.repository';

function aliasesOf(value: MasterRecord['aliases']): string[] {
  return Array.isArray(value)
    ? value.filter((alias): alias is string => typeof alias === 'string')
    : [];
}

export function toMasterItem(type: MasterType, row: MasterRecord): MasterItem {
  return {
    id: row.id.toString(),
    name: row.name,
    slug: row.slug,
    aliases: aliasesOf(row.aliases),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
    ...(type === 'locations'
      ? {
          kind: row.kind as LocationKind,
          parent: row.parent ? { id: row.parent.id.toString(), name: row.parent.name } : null,
          stateCode: row.stateCode ?? null,
        }
      : {}),
    ...(type === 'reason-codes' ? { category: row.category as ReasonCategory } : {}),
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** Pickers show the state next to a city and the category next to a reason. */
export function toMasterOption(type: MasterType, row: MasterRecord): MasterOption {
  let hint: string | undefined;
  if (type === 'locations') hint = row.parent ? row.parent.name : 'State / UT';
  if (type === 'reason-codes') hint = REASON_CATEGORY_LABEL[row.category as ReasonCategory];
  return { id: row.id.toString(), name: row.name, ...(hint ? { hint } : {}) };
}

/** The audited view of a row: what an admin can change. */
export function auditView(row: MasterRecord) {
  return {
    name: row.name,
    aliases: aliasesOf(row.aliases),
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    ...(row.parentId !== undefined ? { parentId: row.parentId?.toString() ?? null } : {}),
    ...(row.stateCode !== undefined ? { stateCode: row.stateCode } : {}),
  };
}
