import { Injectable } from '@nestjs/common';
import type { DbClient, Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

@Injectable()
export class FilesRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.StoredFileUncheckedCreateInput, db: DbClient = this.prisma.client) {
    return db.storedFile.create({ data });
  }

  find(id: string, orgId: string, db: DbClient = this.prisma.client) {
    return db.storedFile.findFirst({ where: { id, orgId, deletedAt: null } });
  }

  findMany(ids: string[], orgId: string) {
    return this.prisma.client.storedFile.findMany({
      where: { id: { in: ids }, orgId, deletedAt: null },
      select: { id: true, originalName: true, mime: true, size: true, scanStatus: true },
    });
  }
}
