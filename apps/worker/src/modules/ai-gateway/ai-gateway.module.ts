import { Module } from '@nestjs/common';
import { AiGateway } from './application/ai-gateway.service';
import { AnthropicProvider } from './infra/anthropic.provider';

/** Provider-agnostic access to AI models, with a cost and audit ledger (docs/prd.md §6). */
@Module({
  providers: [AnthropicProvider, AiGateway],
  exports: [AiGateway],
})
export class AiGatewayModule {}
