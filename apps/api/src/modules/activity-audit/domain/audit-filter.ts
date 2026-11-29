/** IST is UTC+05:30 with no daylight saving. */
const IST_OFFSET = '+05:30';

export interface AuditFilter {
  module?: string | undefined;
  action?: string | undefined;
  entityType?: string | undefined;
  entityId?: string | undefined;
  actorType?: string | undefined;
  /** Already resolved from an email; an empty list matches nothing. */
  actorIds?: string[] | undefined;
  /** IST calendar days, inclusive. */
  from?: string | undefined;
  to?: string | undefined;
  /** Rows with a smaller id than this (ids grow with time). */
  beforeId?: bigint | undefined;
}

/** The UTC instants an inclusive IST day range covers: [start, end). */
export function istDayRange(from?: string, to?: string): { gte?: Date; lt?: Date } {
  const range: { gte?: Date; lt?: Date } = {};
  if (from) range.gte = new Date(`${from}T00:00:00${IST_OFFSET}`);
  if (to) {
    const end = new Date(`${to}T00:00:00${IST_OFFSET}`);
    end.setUTCDate(end.getUTCDate() + 1);
    range.lt = end;
  }
  return range;
}

/** Matches an action exactly or as a dotted prefix: "auth.login" covers auth.login.failed. */
export function actionMatch(action: string) {
  return { OR: [{ action }, { action: { startsWith: `${action}.` } }] };
}
