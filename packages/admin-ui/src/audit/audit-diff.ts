export type DiffChange = 'added' | 'removed' | 'changed' | 'same';

export interface DiffRow {
  key: string;
  before: string | undefined;
  after: string | undefined;
  change: DiffChange;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Compact display of a JSON value: strings as-is, everything else as JSON. */
export function displayValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null) return 'null';
  return JSON.stringify(value);
}

/**
 * Field-by-field comparison of an audit entry's before/after snapshots (top-level keys).
 * Non-object snapshots are compared as a single "value" row.
 */
export function diffSnapshots(before: unknown, after: unknown): DiffRow[] {
  const left = asRecord(before);
  const right = asRecord(after);
  if (!left && !right) {
    if (before == null && after == null) return [];
    return [row('value', before, after, before != null, after != null)];
  }
  const a = left ?? {};
  const b = right ?? {};
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  // Update entries often record only the changed fields in "after": a key missing there was
  // left as it was, not removed.
  return keys.map((key) =>
    left && right && !(key in b)
      ? row(key, a[key], a[key], true, true)
      : row(key, a[key], b[key], key in a, key in b),
  );
}

function row(
  key: string,
  before: unknown,
  after: unknown,
  hasBefore: boolean,
  hasAfter: boolean,
): DiffRow {
  const beforeText = hasBefore ? displayValue(before) : undefined;
  const afterText = hasAfter ? displayValue(after) : undefined;
  const change: DiffChange = !hasBefore
    ? 'added'
    : !hasAfter
      ? 'removed'
      : beforeText === afterText
        ? 'same'
        : 'changed';
  return { key, before: beforeText, after: afterText, change };
}
