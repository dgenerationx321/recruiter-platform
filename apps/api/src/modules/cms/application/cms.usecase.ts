import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CMS_LIMITS,
  type CmsHome,
  type CmsPageDetail,
  type CmsPageItem,
  type CmsPageRequest,
  CommonErrorCode,
  istToday,
  liveBanners,
  newId,
  type PublicCmsPage,
  type PublicSiteContent,
  type UpdateCmsPageRequest,
} from '@recruit/contracts';
import { Prisma } from '@recruit/db';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { ClientDirectory } from '../../organizations';
import { SettingsService } from '../../settings';
import { sanitizePageHtml } from '../domain/page-content';
import { type CmsPageRow, CmsPagesRepository } from '../infra/cms-pages.repository';

const notFound = () =>
  new AppError(CommonErrorCode.NOT_FOUND, 'Page not found', { status: HttpStatus.NOT_FOUND });

const slugTaken = () =>
  new AppError(CommonErrorCode.CONFLICT, 'Another page uses this address', {
    status: HttpStatus.CONFLICT,
    details: { issues: [{ path: 'slug', message: 'Another page uses this address' }] },
  });

const isUniqueViolation = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';

function toItem(row: CmsPageRow): CmsPageItem {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    published: row.published,
    showInFooter: row.showInFooter,
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}

const toDetail = (row: CmsPageRow): CmsPageDetail => ({ ...toItem(row), bodyHtml: row.bodyHtml });

/**
 * FR-ADM-11: the job board's home page (headline, banners, popular searches, featured
 * companies) and its static pages, edited by admins and read by the public site.
 */
@Injectable()
export class CmsUseCase {
  constructor(
    private readonly pages: CmsPagesRepository,
    private readonly settings: SettingsService,
    private readonly clients: ClientDirectory,
    private readonly audit: AuditService,
  ) {}

  getHome(): Promise<CmsHome> {
    return this.settings.getCmsHome();
  }

  updateHome(value: CmsHome): Promise<CmsHome> {
    const ids = value.banners.map((b) => b.id);
    if (new Set(ids).size !== ids.length) {
      throw new AppError(CommonErrorCode.VALIDATION_FAILED, 'Each banner needs its own id', {
        status: HttpStatus.BAD_REQUEST,
      });
    }
    return this.settings.updateCmsHome(value);
  }

  async site(now = new Date()): Promise<PublicSiteContent> {
    const [home, footer] = await Promise.all([
      this.settings.getCmsHome(),
      this.pages.footer(await this.clients.platformOrgId()),
    ]);
    return { home, banners: liveBanners(home.banners, istToday(now)), footer };
  }

  async listPages(): Promise<CmsPageItem[]> {
    return (await this.pages.list(await this.clients.platformOrgId())).map(toItem);
  }

  async getPage(id: string): Promise<CmsPageDetail> {
    return toDetail(await this.load(id));
  }

  async publicPage(slug: string): Promise<PublicCmsPage> {
    const row = await this.pages.bySlug(slug);
    if (!row?.published) throw notFound();
    return {
      slug: row.slug,
      title: row.title,
      bodyHtml: row.bodyHtml,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async createPage(input: CmsPageRequest): Promise<CmsPageDetail> {
    const orgId = await this.clients.platformOrgId();
    if ((await this.pages.count(orgId)) >= CMS_LIMITS.pages) {
      throw new AppError('CMS_PAGE_LIMIT', `Up to ${CMS_LIMITS.pages} pages`, {
        status: HttpStatus.UNPROCESSABLE_ENTITY,
      });
    }
    const { userId } = RequestContext.requireActor();
    const id = newId();
    try {
      await this.pages.transaction(async (tx) => {
        await tx.cmsPage.create({
          data: {
            id,
            orgId,
            slug: input.slug,
            title: input.title,
            bodyHtml: sanitizePageHtml(input.bodyHtml),
            published: input.published,
            showInFooter: input.showInFooter,
            createdBy: userId,
            updatedBy: userId,
          },
        });
        await this.audit.record(
          {
            action: 'cms.page.created',
            entityType: 'cms_page',
            entityId: id,
            orgId,
            after: { slug: input.slug, title: input.title, published: input.published },
          },
          tx,
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw slugTaken();
      throw e;
    }
    return this.getPage(id);
  }

  async updatePage(id: string, input: UpdateCmsPageRequest): Promise<CmsPageDetail> {
    const row = await this.load(id);
    const { userId } = RequestContext.requireActor();
    try {
      await this.pages.transaction(async (tx) => {
        const { count } = await tx.cmsPage.updateMany({
          where: { id, version: input.version },
          data: {
            slug: input.slug,
            title: input.title,
            bodyHtml: sanitizePageHtml(input.bodyHtml),
            published: input.published,
            showInFooter: input.showInFooter,
            updatedBy: userId,
            version: { increment: 1 },
          },
        });
        if (count !== 1) {
          throw new AppError(CommonErrorCode.CONFLICT, 'Someone else changed this page', {
            status: HttpStatus.CONFLICT,
          });
        }
        await this.audit.record(
          {
            action: 'cms.page.updated',
            entityType: 'cms_page',
            entityId: id,
            orgId: row.orgId,
            before: { slug: row.slug, title: row.title, published: row.published },
            after: { slug: input.slug, title: input.title, published: input.published },
          },
          tx,
        );
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw slugTaken();
      throw e;
    }
    return this.getPage(id);
  }

  async deletePage(id: string): Promise<void> {
    const row = await this.load(id);
    await this.pages.transaction(async (tx) => {
      await tx.cmsPage.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'cms.page.deleted',
          entityType: 'cms_page',
          entityId: id,
          orgId: row.orgId,
          before: { slug: row.slug, title: row.title, bodyHtml: row.bodyHtml },
        },
        tx,
      );
    });
  }

  private async load(id: string): Promise<CmsPageRow> {
    const row = await this.pages.find(id, await this.clients.platformOrgId());
    if (!row) throw notFound();
    return row;
  }
}
