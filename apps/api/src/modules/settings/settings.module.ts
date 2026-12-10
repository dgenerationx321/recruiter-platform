import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import {
  AdminSettingsController,
  PublicFeaturesController,
  StageNamesController,
} from './api/admin-settings.controller';
import { SettingsService } from './application/settings.service';
import { SettingsRepository } from './infra/settings.repository';

@Module({
  imports: [ActivityAuditModule],
  controllers: [AdminSettingsController, PublicFeaturesController, StageNamesController],
  providers: [SettingsRepository, SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
