import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  type CmsHome,
  CmsHomeSchema,
  type CmsPageDetail,
  type CmsPageItem,
  type CmsPageRequest,
  CmsPageRequestSchema,
  type PublicCmsPage,
  type PublicSiteContent,
  UlidSchema,
  type UpdateCmsPageRequest,
  UpdateCmsPageSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import { RequirePermission } from '../../iam';
import { CmsUseCase } from '../application/cms.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-ADM-11: admins edit the job board's content. */
@Controller('admin/cms')
export class CmsController {
  constructor(private readonly cms: CmsUseCase) {}

  @Get('home')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  home(): Promise<CmsHome> {
    return this.cms.getHome();
  }

  @Put('home')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  updateHome(@Body(new ZodPipe(CmsHomeSchema)) body: CmsHome): Promise<CmsHome> {
    return this.cms.updateHome(body);
  }

  @Get('pages')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  pages(): Promise<CmsPageItem[]> {
    return this.cms.listPages();
  }

  @Post('pages')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  create(@Body(new ZodPipe(CmsPageRequestSchema)) body: CmsPageRequest): Promise<CmsPageDetail> {
    return this.cms.createPage(body);
  }

  @Get('pages/:id')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  page(@Param('id', id) pageId: string): Promise<CmsPageDetail> {
    return this.cms.getPage(pageId);
  }

  @Put('pages/:id')
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  update(
    @Param('id', id) pageId: string,
    @Body(new ZodPipe(UpdateCmsPageSchema)) body: UpdateCmsPageRequest,
  ): Promise<CmsPageDetail> {
    return this.cms.updatePage(pageId, body);
  }

  @Delete('pages/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('cms.content.manage', { minScope: 'all' })
  remove(@Param('id', id) pageId: string): Promise<void> {
    return this.cms.deletePage(pageId);
  }
}

const slug = new ZodPipe(
  z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
);

/** What the public site reads; cached briefly. */
@Controller('public/site')
export class PublicSiteController {
  constructor(private readonly cms: CmsUseCase) {}

  @Public()
  @Get()
  @Header('Cache-Control', 'public, max-age=60')
  site(): Promise<PublicSiteContent> {
    return this.cms.site();
  }

  @Public()
  @Get('pages/:slug')
  @Header('Cache-Control', 'public, max-age=60')
  page(@Param('slug', slug) value: string): Promise<PublicCmsPage> {
    return this.cms.publicPage(value);
  }
}
