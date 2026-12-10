import { UlidSchema } from '@recruit/contracts';

/** Position in an "updated, then id" ordering, opaque to partners. */
export function encodePartnerCursor(updatedAt: Date, id: string): string {
  return Buffer.from(`${updatedAt.toISOString()}|${id}`).toString('base64url');
}

export function decodePartnerCursor(cursor: string): { updatedAt: Date; id: string } | null {
  const [at, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  if (!at || !id || !UlidSchema.safeParse(id).success) return null;
  const updatedAt = new Date(at);
  return Number.isNaN(updatedAt.getTime()) ? null : { updatedAt, id };
}

/**
 * Prisma `where` for "after this position", given the filter's own start time: records changed
 * later, or at the same instant with a larger id.
 */
export function afterCursor(query: {
  updatedSince?: string | undefined;
  cursor?: string | undefined;
}): { OR?: object[]; updatedAt?: { gte: Date } } | null {
  if (query.cursor) {
    const at = decodePartnerCursor(query.cursor);
    if (!at) return null;
    return {
      OR: [{ updatedAt: { gt: at.updatedAt } }, { updatedAt: at.updatedAt, id: { gt: at.id } }],
    };
  }
  return query.updatedSince ? { updatedAt: { gte: new Date(query.updatedSince) } } : {};
}
