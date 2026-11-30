import { createHash } from 'node:crypto';

/** Resumes longer than this are cut before parsing; the profile fields sit near the top. */
export const MAX_PARSE_CHARS = 40_000;

/** Below this, the file is almost certainly a scanned image (no text layer). */
export const MIN_TEXT_CHARS = 50;

/**
 * Extracted text in a stable form: Unicode-normalised, one space between words, no blank-line
 * runs, no zero-width or control characters. Two copies of the same resume hash alike.
 */
export function normalizeText(raw: string): string {
  return (
    raw
      .normalize('NFKC')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200d\ufeff]/g, '')
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
      .filter((line, i, lines) => line !== '' || (i > 0 && lines[i - 1] !== ''))
      .join('\n')
      .trim()
  );
}

export function textHash(normalized: string): string {
  return createHash('sha256').update(normalized).digest('hex');
}
