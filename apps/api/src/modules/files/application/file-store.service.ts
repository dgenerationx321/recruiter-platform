import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  detectAudioType,
  CANDIDATE_LIMITS,
  DOWNLOADABLE_SCAN_STATUSES,
  type FileDownload,
  type FileScanStatus,
  IMPORT_LIMITS,
  type ImportKind,
  newId,
} from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { FileErrors } from '../domain/file-errors';
import {
  detectImportType,
  detectResumeType,
  detectScanType,
  IMPORT_MIME_TYPES,
  RequestContext,
  safeFileName,
} from '@recruit/server-core';
import { FilesRepository } from '../infra/files.repository';
import { ObjectStorage } from '../infra/object-storage';

/** How long a download link works. Long enough to start the download, short enough to not share. */
const DOWNLOAD_TTL_SECONDS = 5 * 60;

export interface IncomingFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** A file already in object storage, not yet recorded in the database. */
export interface UploadedFile {
  id: string;
  orgId: string;
  key: string;
  bucket: string;
  originalName: string;
  mime: string;
  size: number;
  checksum: string;
}

export interface StoredFileRef {
  id: string;
  originalName: string;
  mime: string;
  size: number;
  scanStatus: FileScanStatus;
}

/**
 * The file service (FR-PLT-03) for other modules. Uploading is two steps so the database row
 * can join the caller's transaction: `uploadResume` checks the file and puts it in the bucket,
 * then `record` writes its row with the owner. The worker scans every new file before it can be
 * downloaded.
 */
@Injectable()
export class FileStore {
  constructor(
    private readonly storage: ObjectStorage,
    private readonly repository: FilesRepository,
  ) {}

  async uploadResume(
    file: IncomingFile | undefined,
    orgId: string,
    folder: string,
  ): Promise<UploadedFile> {
    if (!file || file.size === 0) throw FileErrors.missing();
    if (file.size > CANDIDATE_LIMITS.resumeBytes) throw FileErrors.tooLarge();
    const type = detectResumeType(file.buffer, file.originalname);
    if (!type) throw FileErrors.unsupportedType();

    const id = newId();
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const key = `${folder}/${id}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime, checksum);
    return {
      id,
      orgId,
      key,
      bucket: this.storage.bucket,
      originalName: safeFileName(file.originalname, type.ext),
      mime: type.mime,
      size: file.size,
      checksum,
    };
  }

  /** A recorded answer (WebM, Ogg, MP4/M4A, WAV, MP3), read from its bytes. */
  async uploadAudio(
    file: IncomingFile | undefined,
    orgId: string,
    folder: string,
    maxBytes: number,
  ): Promise<UploadedFile> {
    if (!file || file.size === 0) throw FileErrors.missing();
    if (file.size > maxBytes) throw FileErrors.tooLarge(maxBytes);
    const type = detectAudioType(file.buffer);
    if (!type) throw FileErrors.unsupportedType('Record in the browser, or upload an audio file');
    const id = newId();
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const key = `${folder}/${id}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime, checksum);
    return {
      id,
      orgId,
      key,
      bucket: this.storage.bucket,
      originalName: `answer.${type.ext}`,
      mime: type.mime,
      size: file.size,
      checksum,
    };
  }

  /** A scanned or photographed document (PDF, JPEG, PNG) up to `maxBytes`, e.g. for joining. */
  async uploadScan(
    file: IncomingFile | undefined,
    orgId: string,
    folder: string,
    maxBytes: number,
  ): Promise<UploadedFile> {
    if (!file || file.size === 0) throw FileErrors.missing();
    if (file.size > maxBytes) throw FileErrors.tooLarge();
    const type = detectScanType(file.buffer);
    if (!type) throw FileErrors.unsupportedType('Upload a PDF, JPG or PNG');
    const id = newId();
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const key = `${folder}/${id}.${type.ext}`;
    await this.storage.put(key, file.buffer, type.mime, checksum);
    return {
      id,
      orgId,
      key,
      bucket: this.storage.bucket,
      originalName: safeFileName(file.originalname, type.ext),
      mime: type.mime,
      size: file.size,
      checksum,
    };
  }

  /** A document attached to a message: PDF, DOC or DOCX, with the same checks as a resume. */
  uploadDocument(
    file: IncomingFile | undefined,
    orgId: string,
    folder: string,
  ): Promise<UploadedFile> {
    return this.uploadResume(file, orgId, folder);
  }

  /** Name, size and scan state of several files. */
  async refs(ids: string[], orgId: string): Promise<Map<string, StoredFileRef>> {
    if (ids.length === 0) return new Map();
    const rows = await this.repository.findMany([...new Set(ids)], orgId);
    return new Map(rows.map((r) => [r.id, toRef(r)]));
  }

  /** A bulk-import file: a .zip of resumes or an .xlsx sheet, told apart by its bytes. */
  async uploadImport(
    file: IncomingFile | undefined,
    orgId: string,
  ): Promise<UploadedFile & { kind: ImportKind }> {
    if (!file || file.size === 0) throw FileErrors.missing();
    const kind = detectImportType(file.buffer, file.originalname);
    if (!kind) throw FileErrors.unsupportedType('Upload a .zip of resumes or an .xlsx sheet');
    const max = kind === 'resumes' ? IMPORT_LIMITS.zipBytes : IMPORT_LIMITS.spreadsheetBytes;
    if (file.size > max) throw FileErrors.tooLarge(max);

    const id = newId();
    const ext = kind === 'resumes' ? 'zip' : 'xlsx';
    const mime = IMPORT_MIME_TYPES[kind];
    const checksum = createHash('sha256').update(file.buffer).digest('hex');
    const key = `imports/${id}.${ext}`;
    await this.storage.put(key, file.buffer, mime, checksum);
    return {
      id,
      orgId,
      key,
      bucket: this.storage.bucket,
      originalName: safeFileName(file.originalname, ext),
      mime,
      size: file.size,
      checksum,
      kind,
    };
  }

  /** Writes the file's row, pending its virus scan. */
  async record(
    file: UploadedFile,
    owner: { type: string; id: string },
    db: DbClient,
  ): Promise<StoredFileRef> {
    const row = await this.repository.create(
      {
        id: file.id,
        orgId: file.orgId,
        bucket: file.bucket,
        key: file.key,
        originalName: file.originalName,
        mime: file.mime,
        size: file.size,
        checksum: file.checksum,
        ownerType: owner.type,
        ownerId: owner.id,
        createdBy: RequestContext.current()?.actor?.userId ?? null,
      },
      db,
    );
    return toRef(row);
  }

  /** A short-lived link to download the file, once it has passed the virus scan. */
  async downloadLink(fileId: string, orgId: string): Promise<FileDownload> {
    const file = await this.repository.find(fileId, orgId);
    if (!file) throw FileErrors.notFound();
    if (!isDownloadable(file.scanStatus)) throw FileErrors.notReady(file.scanStatus);
    const url = await this.storage.signedDownload(
      file.key,
      file.originalName,
      DOWNLOAD_TTL_SECONDS,
    );
    return { url, expiresAt: new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000).toISOString() };
  }
}

export function isDownloadable(scanStatus: string): boolean {
  return DOWNLOADABLE_SCAN_STATUSES.includes(scanStatus as FileScanStatus);
}

function toRef(row: {
  id: string;
  originalName: string;
  mime: string;
  size: number;
  scanStatus: string;
}): StoredFileRef {
  return {
    id: row.id,
    originalName: row.originalName,
    mime: row.mime,
    size: row.size,
    scanStatus: row.scanStatus as FileScanStatus,
  };
}
