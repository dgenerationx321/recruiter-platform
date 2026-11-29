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
}
