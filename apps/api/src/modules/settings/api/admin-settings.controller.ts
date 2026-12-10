import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import {
  type AiSettings,
  AiSettingsSchema,
  type AiUsage,
  type CandidateLoginSettings,
  CandidateLoginSettingsSchema,
  type FeatureFlags,
  FeatureFlagsSchema,
  type StageNames,
  StageNamesSchema,
  UlidSchema,
} from '@recruit/contracts';
import { Public, ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { SettingsService } from '../application/settings.service';

@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settings: SettingsService) {}

  /** Candidate sign-in channels. SMS OTP is optional and off until a provider is configured. */
  @Get('candidate-login')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  getCandidateLogin(): Promise<CandidateLoginSettings> {
    return this.settings.getCandidateLogin();
  }

  @Put('candidate-login')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  updateCandidateLogin(
    @Body(new ZodPipe(CandidateLoginSettingsSchema)) body: CandidateLoginSettings,
  ): Promise<CandidateLoginSettings> {
    return this.settings.updateCandidateLogin(body);
  }

  @Get('ai')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  getAi(): Promise<AiSettings> {
    return this.settings.getAi();
  }

  @Put('ai')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  updateAi(@Body(new ZodPipe(AiSettingsSchema)) body: AiSettings): Promise<AiSettings> {
    return this.settings.updateAi(body);
  }

  @Get('ai/usage')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  aiUsage(): Promise<AiUsage> {
    return this.settings.aiUsage();
  }

  @Get('features')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  getFeatures(): Promise<FeatureFlags> {
    return this.settings.getFeatures();
  }

  @Put('features')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  updateFeatures(@Body(new ZodPipe(FeatureFlagsSchema)) body: FeatureFlags): Promise<FeatureFlags> {
    return this.settings.updateFeatures(body);
  }
}

/** FR-ADM-06: a client's own names for pipeline stages. */
@Controller('admin/orgs/:id/stage-names')
export class StageNamesController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  @RequirePermission('organizations.org.read')
  get(@Param('id', new ZodPipe(UlidSchema)) id: string): Promise<StageNames> {
    return this.settings.getStageNames(id);
  }

  @Put()
  @RequirePermission('organizations.org.manage')
  update(
    @Param('id', new ZodPipe(UlidSchema)) id: string,
    @Body(new ZodPipe(StageNamesSchema)) body: StageNames,
  ): Promise<StageNames> {
    return this.settings.updateStageNames(id, body);
  }
}

/** Which features are on, for every portal to show or hide them (FR-ADM-12). */
@Controller('public/features')
export class PublicFeaturesController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get()
  get(): Promise<FeatureFlags> {
    return this.settings.getFeatures();
  }
}
