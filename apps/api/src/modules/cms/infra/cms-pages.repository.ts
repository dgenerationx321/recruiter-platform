import { Injectable } from '@nestjs/common';
import type { Prisma } from '@recruit/db';
import { PrismaService } from '../../../infra/prisma.service';

export type CmsPageRow = Prisma.CmsPageGetPayload<object>;

@Injectable()
export class CmsPagesRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.client.$transaction(fn);
  }

  list(orgId: string): Promise<CmsPageRow[]> {
    return this.prisma.client.cmsPage.findMany({ where: { orgId }, orderBy: { title: 'asc' } });
  }

  count(orgId: string): Promise<number> {
    return this.prisma.client.cmsPage.count({ where: { orgId } });
  }

  find(id: string, orgId: string): Promise<CmsPageRow | null> {
    return this.prisma.client.cmsPage.findFirst({ where: { id, orgId } });
  }

  bySlug(slug: string): Promise<CmsPageRow | null> {
    return this.prisma.client.cmsPage.findUnique({ where: { slug } });
  }

  footer(orgId: string): Promise<{ slug: string; title: string }[]> {
    return this.prisma.client.cmsPage.findMany({
      where: { orgId, published: true, showInFooter: true },
      select: { slug: true, title: true },
      orderBy: { title: 'asc' },
    });
  }
}
