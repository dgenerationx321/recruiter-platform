import { Body, Controller, Get, Put } from '@nestjs/common';
import { type CandidateLoginSettings, CandidateLoginSettingsSchema } from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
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
}
