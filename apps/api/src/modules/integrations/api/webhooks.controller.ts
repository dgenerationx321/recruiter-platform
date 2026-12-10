import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import {
  UlidSchema,
  type UpdateWebhookEndpointRequest,
  UpdateWebhookEndpointSchema,
  type WebhookDeliveryItem,
  type WebhookEndpointItem,
  type WebhookEndpointRequest,
  WebhookEndpointRequestSchema,
  type WebhookSecret,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { WebhooksUseCase } from '../application/webhooks.usecase';

const id = new ZodPipe(UlidSchema);

/** FR-BD-03, FR-PLT-09: outgoing webhooks for a CRM or partner system. Super admins only. */
@Controller('admin')
export class WebhooksController {
  constructor(private readonly webhooks: WebhooksUseCase) {}

  @Get('webhooks')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  list(): Promise<WebhookEndpointItem[]> {
    return this.webhooks.list();
  }

  /** The signing secret is in the response once; store it on the receiving side. */
  @Post('webhooks')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  create(
    @Body(new ZodPipe(WebhookEndpointRequestSchema)) body: WebhookEndpointRequest,
  ): Promise<WebhookSecret> {
    return this.webhooks.create(body);
  }

  @Put('webhooks/:id')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  update(
    @Param('id', id) endpointId: string,
    @Body(new ZodPipe(UpdateWebhookEndpointSchema)) body: UpdateWebhookEndpointRequest,
  ): Promise<WebhookEndpointItem> {
    return this.webhooks.update(endpointId, body);
  }

  @Delete('webhooks/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  remove(@Param('id', id) endpointId: string): Promise<void> {
    return this.webhooks.remove(endpointId);
  }

  @Post('webhooks/:id/rotate-secret')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  rotate(@Param('id', id) endpointId: string): Promise<WebhookSecret> {
    return this.webhooks.rotate(endpointId);
  }

  @Post('webhooks/:id/test')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  test(@Param('id', id) endpointId: string): Promise<void> {
    return this.webhooks.test(endpointId);
  }

  @Get('webhooks/:id/deliveries')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  deliveries(@Param('id', id) endpointId: string): Promise<WebhookDeliveryItem[]> {
    return this.webhooks.deliveries(endpointId);
  }

  @Post('webhook-deliveries/:id/retry')
  @RequirePermission('settings.setting.manage', { minScope: 'all' })
  retry(@Param('id', id) deliveryId: string): Promise<WebhookDeliveryItem> {
    return this.webhooks.retry(deliveryId);
  }
}
