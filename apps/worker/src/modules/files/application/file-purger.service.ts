import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../infra/infra.module';
import { ObjectStore } from '../infra/object-store';

/** Removes files from object storage for good (DPDP erasure) and marks their rows deleted. */
@Injectable()
export class FilePurger {
  private readonly logger = new Logger(FilePurger.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly store: ObjectStore,
  ) {}

  async purge(fileIds: string[]): Promise<number> {
    if (fileIds.length === 0) return 0;
    const files = await this.prisma.client.storedFile.findMany({
      where: { id: { in: fileIds } },
      select: { id: true, bucket: true, key: true },
    });
    for (const f of files) {
      await this.store.remove(f.bucket, f.key);
    }
    await this.prisma.client.storedFile.updateMany({
      where: { id: { in: files.map((f) => f.id) } },
      data: { deletedAt: new Date() },
    });
    this.logger.log(`Purged ${files.length} file(s)`);
    return files.length;
  }
}
