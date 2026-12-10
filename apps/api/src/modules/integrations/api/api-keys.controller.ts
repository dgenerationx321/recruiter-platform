import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import {
  type ApiKeyCreated,
  type ApiKeyItem,
  type CreateApiKeyRequest,
  CreateApiKeySchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { ApiKeysUseCase } from '../application/api-keys.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-PLT-09: partner API keys. Super admins only. */
@Controller('admin/api-keys')
export class ApiKeysController {
  constructor(private readonly keys: ApiKeysUseCase) {}

  @Get()
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  list(): Promise<ApiKeyItem[]> {
    return this.keys.list();
  }

  /** The full key is in the response once; only its hash is kept. */
  @Post()
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  create(@Body(new ZodPipe(CreateApiKeySchema)) body: CreateApiKeyRequest): Promise<ApiKeyCreated> {
    return this.keys.create(body);
  }

  @Post(':id/revoke')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  revoke(@Param('id', id) keyId: string): Promise<ApiKeyItem> {
    return this.keys.revoke(keyId);
  }
}
