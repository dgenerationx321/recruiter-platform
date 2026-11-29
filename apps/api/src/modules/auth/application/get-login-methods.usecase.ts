import { Injectable } from '@nestjs/common';
import type { LoginMethodsResponse } from '@recruit/contracts';
import { SettingsService } from '../../settings';

/** Which sign-in methods the candidate site should show (admin-controlled; SMS optional). */
@Injectable()
export class GetLoginMethodsUseCase {
  constructor(private readonly settings: SettingsService) {}

  async execute(): Promise<LoginMethodsResponse> {
    return { candidate: await this.settings.getCandidateLogin() };
  }
}
