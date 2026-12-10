import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { SettingsModule } from '../settings';
import { CmsController, PublicSiteController } from './api/cms.controller';
import { CmsUseCase } from './application/cms.usecase';
import { CmsPagesRepository } from './infra/cms-pages.repository';

/** FR-ADM-11: job-board content (home page and static pages). */
@Module({
  imports: [IamModule, ActivityAuditModule, OrganizationsModule, SettingsModule],
  controllers: [CmsController, PublicSiteController],
  providers: [CmsUseCase, CmsPagesRepository],
})
export class CmsModule {}
