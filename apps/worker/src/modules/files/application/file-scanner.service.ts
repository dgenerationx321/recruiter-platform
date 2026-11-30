import { Injectable, Logger } from '@nestjs/common';
import type { FileScanStatus } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';
import { clamdScan } from '../infra/clamd';
import { ObjectStore } from '../infra/object-store';

export interface ScannedFile {
  id: string;
  mime: string;
  originalName: string;
  status: FileScanStatus;
  bytes: Buffer;
}

/**
 * The virus check every upload passes before anyone can download or parse it (FR-PLT-03). The
 * verdict is stored on the file row, so a retried job does not scan twice.
 */
@Injectable()
export class FileScanner {
  private readonly logger = new Logger(FileScanner.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ObjectStore,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  /** Downloads the file and scans it if that has not happened yet. Null when it is gone. */
  async fetchScanned(fileId: string): Promise<ScannedFile | null> {
    const file = await this.prisma.client.storedFile.findFirst({
      where: { id: fileId, deletedAt: null },
    });
    if (!file) return null;
    const bytes = await this.store.get(file.bucket, file.key);
    let status = file.scanStatus as FileScanStatus;
    if (status === 'pending' || status === 'failed') {
      status = await this.scan(bytes, fileId);
      await this.prisma.client.storedFile.update({
        where: { id: fileId },
        data: { scanStatus: status, scannedAt: new Date() },
      });
    }
    return { id: file.id, mime: file.mime, originalName: file.originalName, status, bytes };
  }

  private async scan(bytes: Buffer, fileId: string): Promise<FileScanStatus> {
    if (this.env.FILE_SCAN_MODE === 'off') return 'skipped';
    // A clamd error throws, so the job retries rather than letting an unscanned file through.
    const verdict = await clamdScan(bytes, {
      host: this.env.CLAMAV_HOST,
      port: this.env.CLAMAV_PORT,
      timeoutMs: 60_000,
    });
    if (!verdict.infected) return 'clean';
    this.logger.warn({ fileId, signature: verdict.signature }, 'Infected upload blocked');
    return 'infected';
  }
}
