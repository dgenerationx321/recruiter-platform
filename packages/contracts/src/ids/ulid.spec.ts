import { idTimestamp, newId, ULID_PATTERN } from './ulid';

describe('newId', () => {
  it('produces 26-char Crockford base32 ULIDs', () => {
    expect(newId()).toMatch(ULID_PATTERN);
  });

  it('encodes the creation time', () => {
    const now = Date.UTC(2026, 10, 29, 8, 0, 0);
    expect(idTimestamp(newId(now))).toBe(now);
  });

  it('sorts in creation order, even within the same millisecond', () => {
    const now = Date.now();
    const ids = Array.from({ length: 1000 }, () => newId(now));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
