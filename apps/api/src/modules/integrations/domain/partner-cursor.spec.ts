import { afterCursor, decodePartnerCursor, encodePartnerCursor } from './partner-cursor';

describe('partner cursor', () => {
  const at = new Date('2026-12-10T10:00:00.000Z');
  const id = '01JF0000000000000000000000';

  it('round-trips and refuses tampered cursors', () => {
    expect(decodePartnerCursor(encodePartnerCursor(at, id))).toEqual({ updatedAt: at, id });
    expect(decodePartnerCursor(Buffer.from('nope|x').toString('base64url'))).toBeNull();
  });

  it('continues after the cursor, or from updatedSince', () => {
    expect(afterCursor({ cursor: encodePartnerCursor(at, id) })).toEqual({
      OR: [{ updatedAt: { gt: at } }, { updatedAt: at, id: { gt: id } }],
    });
    expect(afterCursor({ updatedSince: '2026-12-01T00:00:00Z' })).toEqual({
      updatedAt: { gte: new Date('2026-12-01T00:00:00Z') },
    });
    expect(afterCursor({})).toEqual({});
    expect(afterCursor({ cursor: 'garbage-cursor' })).toBeNull();
  });
});
