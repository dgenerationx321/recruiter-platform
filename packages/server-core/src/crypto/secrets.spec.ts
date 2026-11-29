import { randomBytes } from 'node:crypto';
import { randomDigits, randomToken, SecretBox, safeEqualHex, sha256Hex } from './secrets';

const key = randomBytes(32).toString('base64');

describe('SecretBox', () => {
  it('round-trips a secret and uses a fresh IV every time', () => {
    const box = new SecretBox(key);
    const a = box.encrypt('JBSWY3DPEHPK3PXP');
    const b = box.encrypt('JBSWY3DPEHPK3PXP');
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(box.decrypt(a)).toBe('JBSWY3DPEHPK3PXP');
  });

  it('rejects tampered ciphertext', () => {
    const box = new SecretBox(key);
    const [v, iv, tag, data] = box.encrypt('123456').split('.');
    const flipped = Buffer.from(data as string, 'base64url');
    flipped[0] = (flipped[0] as number) ^ 1;
    expect(() => box.decrypt([v, iv, tag, flipped.toString('base64url')].join('.'))).toThrow();
  });

  it('rejects values sealed with another key', () => {
    const sealed = new SecretBox(key).encrypt('x');
    expect(() => new SecretBox(randomBytes(32).toString('base64')).decrypt(sealed)).toThrow();
  });

  it('requires a 32-byte key', () => {
    expect(() => new SecretBox(randomBytes(16).toString('base64'))).toThrow(/32 bytes/);
  });
});

describe('token helpers', () => {
  it('hashes deterministically and compares in constant time', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(safeEqualHex(sha256Hex('a'), sha256Hex('a'))).toBe(true);
    expect(safeEqualHex(sha256Hex('a'), sha256Hex('b'))).toBe(false);
    expect(safeEqualHex('ab', 'abcd')).toBe(false);
  });

  it('makes URL-safe tokens and numeric codes', () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const codes = new Set(Array.from({ length: 200 }, () => randomDigits(6)));
    for (const code of codes) expect(code).toMatch(/^\d{6}$/);
    expect(codes.size).toBeGreaterThan(190);
  });
});
