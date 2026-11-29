import { z } from 'zod';

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base32
const TIME_LEN = 10;
const RANDOM_LEN = 16;

let lastTime = -1;
let lastRandom: number[] = [];

function encodeTime(time: number): string {
  let out = '';
  let value = time;
  for (let i = 0; i < TIME_LEN; i++) {
    out = ALPHABET[value % 32] + out;
    value = Math.floor(value / 32);
  }
  return out;
}

function freshRandom(): number[] {
  // Web Crypto: available in Node 24 and browsers, so this module works on both sides.
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(RANDOM_LEN));
  return Array.from(bytes, (byte) => byte % 32);
}

/** Increments the base32 digits in place; returns false on overflow (80 bits used up in 1 ms). */
function increment(digits: number[]): boolean {
  for (let i = digits.length - 1; i >= 0; i--) {
    if ((digits[i] as number) < 31) {
      digits[i] = (digits[i] as number) + 1;
      return true;
    }
    digits[i] = 0;
  }
  return false;
}

/**
 * Monotonic ULID (26 chars, Crockford base32): sortable by creation time, safe to show in URLs.
 * IDs made in the same millisecond still sort in creation order within this process.
 */
export function newId(now: number = Date.now()): string {
  if (now === lastTime && increment(lastRandom)) {
    // reuse lastRandom, already incremented
  } else {
    lastTime = now;
    lastRandom = freshRandom();
  }
  return encodeTime(now) + lastRandom.map((d) => ALPHABET[d]).join('');
}

export const ULID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/;

/** Path/query parameter that must be a ULID, e.g. /admin/users/:id. */
export const UlidSchema = z.string().regex(ULID_PATTERN, 'Invalid id');

/** Creation time encoded in a ULID. */
export function idTimestamp(id: string): number {
  let time = 0;
  for (const char of id.slice(0, TIME_LEN)) time = time * 32 + ALPHABET.indexOf(char);
  return time;
}
