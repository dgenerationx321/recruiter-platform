import { CANDIDATE_LIMITS, IMPORT_LIMITS } from '@recruit/contracts';
import { unzipSync } from 'fflate';

export class ImportFileError extends Error {}

/** One file in the zip, in archive order. `bytes` is null when it was left unpacked. */
export interface ZipEntry {
  name: string;
  bytes: Buffer | null;
  /** Why the entry was left out, worded for the import report. */
  skipReason: string | null;
}

const RESUME_EXTENSIONS = new Set(['pdf', 'docx', 'doc']);

/** Folders, macOS resource forks and hidden files are not part of what people zipped. */
function isNoise(path: string): boolean {
  return (
    path.endsWith('/') ||
    path.startsWith('__MACOSX/') ||
    path.split('/').some((part) => part.startsWith('.'))
  );
}

function baseName(path: string): string {
  return path.replace(/^.*[\\/]/, '');
}

/**
 * The resumes in a bulk-import zip. Only PDF, DOCX and DOC entries up to the resume size limit
 * are unpacked, using the sizes the archive declares, so a small zip cannot expand into
 * gigabytes ("zip bomb"). Throws ImportFileError when the zip as a whole cannot be used.
 */
export function readZipEntries(zip: Buffer): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let unpacked = 0;
  let resumes = 0;
  let unpackedFiles: Record<string, Uint8Array>;
  try {
    unpackedFiles = unzipSync(zip, {
      filter: (file) => {
        if (isNoise(file.name)) return false;
        const name = baseName(file.name);
        const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '';
        let skipReason: string | null = null;
        if (!RESUME_EXTENSIONS.has(ext)) skipReason = 'Not a PDF, DOCX or DOC file';
        else if (file.originalSize > CANDIDATE_LIMITS.resumeBytes) {
          skipReason = 'Larger than 5 MB';
        } else if (file.originalSize === 0) skipReason = 'Empty file';
        else {
          resumes += 1;
          unpacked += file.originalSize;
          if (resumes > IMPORT_LIMITS.zipEntries) {
            throw new ImportFileError(
              `The zip has more than ${IMPORT_LIMITS.zipEntries} resumes. Split it into smaller zips.`,
            );
          }
          if (unpacked > IMPORT_LIMITS.zipUncompressedBytes) {
            throw new ImportFileError('The zip is too large once unpacked. Split it.');
          }
        }
        entries.push({ name: file.name, bytes: null, skipReason });
        return skipReason === null;
      },
    });
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    throw new ImportFileError('The zip could not be opened. Create it again and upload it.');
  }
  return entries.map((entry) => {
    const bytes = unpackedFiles[entry.name];
    return {
      name: baseName(entry.name).slice(0, 255),
      bytes: bytes ? Buffer.from(bytes) : null,
      skipReason: bytes ? null : (entry.skipReason ?? 'Could not be unpacked'),
    };
  });
}
