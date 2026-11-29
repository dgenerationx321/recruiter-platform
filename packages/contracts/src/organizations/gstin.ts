const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** 2-digit state code, 10-char PAN, entity number, 'Z' by default, check character. */
const GSTIN_SHAPE = /^(\d{2})([A-Z]{5}\d{4}[A-Z])([1-9A-Z])([A-Z])([0-9A-Z])$/;

/** GST state codes: 01–38 for states and UTs, 97 for other territory, 99 for centre jurisdiction. */
function validStateCode(code: number): boolean {
  return (code >= 1 && code <= 38) || code === 97 || code === 99;
}

/** The check character for the first 14 characters (GSTN's mod-36 algorithm). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = CHARSET.indexOf(first14.charAt(i)) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(value / 36) + (value % 36);
  }
  return CHARSET.charAt((36 - (sum % 36)) % 36);
}

export type GstinProblem = 'format' | 'state' | 'checksum';

/** Null when valid; otherwise what is wrong. Expects upper case without spaces. */
export function checkGstin(gstin: string): GstinProblem | null {
  const match = GSTIN_SHAPE.exec(gstin);
  if (!match) return 'format';
  if (!validStateCode(Number(match[1]))) return 'state';
  return gstinCheckChar(gstin.slice(0, 14)) === gstin.charAt(14) ? null : 'checksum';
}

/** The PAN embedded in a GSTIN (characters 3–12). */
export function panFromGstin(gstin: string): string {
  return gstin.slice(2, 12);
}
