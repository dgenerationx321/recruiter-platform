import { type ImportKind, RESUME_MIME_TYPES, type ResumeExtension } from '@recruit/contracts';

export interface DetectedType {
  ext: ResumeExtension;
  mime: string;
}

const PDF = Buffer.from('%PDF-');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
/** Entry names sit uncompressed in a zip, so a Word document always contains this text. */
const WORD_ENTRY = Buffer.from('word/document.xml');
/** ...and an Excel workbook this. */
const WORKBOOK_ENTRY = Buffer.from('xl/workbook.xml');

export const IMPORT_MIME_TYPES: Record<ImportKind, string> = {
  resumes: 'application/zip',
  spreadsheet: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function extension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
}

/**
 * The resume format of an upload, read from its bytes rather than the browser's MIME type or
 * the file name, which anyone can fake. Null when it is not a PDF, DOCX or DOC.
 *
 * An OLE container is also what old Excel and PowerPoint files use, so it is accepted only with
 * a .doc name; the parser rejects it later if there is no Word text inside.
 */
export function detectResumeType(bytes: Buffer, fileName: string): DetectedType | null {
  if (bytes.subarray(0, PDF.length).equals(PDF)) {
    return { ext: 'pdf', mime: RESUME_MIME_TYPES.pdf };
  }
  if (bytes.subarray(0, ZIP.length).equals(ZIP) && bytes.includes(WORD_ENTRY)) {
    return { ext: 'docx', mime: RESUME_MIME_TYPES.docx };
  }
  if (bytes.subarray(0, OLE.length).equals(OLE) && extension(fileName) === 'doc') {
    return { ext: 'doc', mime: RESUME_MIME_TYPES.doc };
  }
  return null;
}

/**
 * What a bulk-import upload is, from its bytes and its extension together: an .xlsx workbook, or
 * a .zip (of resumes). Null for anything else, including old .xls files.
 */
export function detectImportType(bytes: Buffer, fileName: string): ImportKind | null {
  if (!bytes.subarray(0, ZIP.length).equals(ZIP)) return null;
  const ext = extension(fileName);
  if (ext === 'xlsx' && bytes.includes(WORKBOOK_ENTRY)) return 'spreadsheet';
  if (ext === 'zip') return 'resumes';
  return null;
}

/**
 * A file name safe to store and to put in a Content-Disposition header: no path, no control
 * characters, at most 200 characters, keeping the extension we detected.
 */
export function safeFileName(original: string, ext: string): string {
  const base = original
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]*$/, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return `${base || 'resume'}.${ext}`;
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** A scanned or photographed document: PDF, JPEG or PNG, read from its bytes. */
export function detectScanType(bytes: Buffer): { ext: 'pdf' | 'jpg' | 'png'; mime: string } | null {
  if (bytes.subarray(0, PDF.length).equals(PDF)) return { ext: 'pdf', mime: 'application/pdf' };
  if (bytes.subarray(0, JPEG.length).equals(JPEG)) return { ext: 'jpg', mime: 'image/jpeg' };
  if (bytes.subarray(0, PNG.length).equals(PNG)) return { ext: 'png', mime: 'image/png' };
  return null;
}
