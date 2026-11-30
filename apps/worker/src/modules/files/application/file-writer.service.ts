import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type FileScanStatus, newId } from '@recruit/contracts';
import type { DbClient } from '@recruit/db';
import { ObjectStore } from '../infra/object-store';

export interface NewFile {
  orgId: string;
  /** Folder in the bucket, e.g. `resumes/<candidateId>`. */
  folder: string;
  bytes: Buffer;
  /** Already cleaned (no path, the right extension). */
  originalName: string;
  ext: string;
  mime: string;
  /** Files taken out of an archive inherit the archive's verdict instead of a new scan. */
  scanStatus: FileScanStatus;
  owner: { type: string; id: string };
  createdBy: string | null;
}

/**
 * Files the worker creates, e.g. resumes taken out of a bulk-import zip. Two steps, like the
 * API's file service: `put` stores the object, `record` writes its row in the caller's
 * transaction.
 */
@Injectable()
export class FileWriter {
  constructor(private readonly store: ObjectStore) {}

  async put(file: NewFile): Promise<{ id: string; key: string; checksum: string }> {
    const id = newId();
    const key = `${file.folder}/${id}.${file.ext}`;
    const checksum = createHash('sha256').update(file.bytes).digest('hex');
    await this.store.put(key, file.bytes, file.mime, checksum);
    return { id, key, checksum };
  }

  async record(
    file: NewFile,
    stored: { id: string; key: string; checksum: string },
    db: DbClient,
  ): Promise<void> {
    await db.storedFile.create({
      data: {
        id: stored.id,
        orgId: file.orgId,
        bucket: this.store.bucket,
        key: stored.key,
        originalName: file.originalName,
        mime: file.mime,
        size: file.bytes.length,
        checksum: stored.checksum,
        scanStatus: file.scanStatus,
        scannedAt: file.scanStatus === 'pending' ? null : new Date(),
        ownerType: file.owner.type,
        ownerId: file.owner.id,
        createdBy: file.createdBy,
      },
    });
  }
}
