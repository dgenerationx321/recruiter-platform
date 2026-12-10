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
  type ContractItem,
  type ContractRequest,
  ContractRequestSchema,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { z } from 'zod';
import { RequirePermission } from '../../iam';
import { ContractsUseCase } from '../application/contracts.usecase';

const id = new ZodPipe(UlidSchema);
const withVersion = new ZodPipe(
  ContractRequestSchema.and(z.object({ version: z.number().int().positive() })),
);

/** FR-ADM-02: client contracts for finance and admins; clients read their own. */
@Controller()
export class ContractsController {
  constructor(private readonly contracts: ContractsUseCase) {}

  @Get('admin/orgs/:id/contracts')
  @RequirePermission('billing.contract.read')
  list(@Param('id', id) clientOrgId: string): Promise<ContractItem[]> {
    return this.contracts.list(clientOrgId);
  }

  @Post('admin/orgs/:id/contracts')
  @RequirePermission('billing.contract.manage', { minScope: 'all' })
  create(
    @Param('id', id) clientOrgId: string,
    @Body(new ZodPipe(ContractRequestSchema)) body: ContractRequest,
  ): Promise<ContractItem> {
    return this.contracts.create(clientOrgId, body);
  }

  @Put('admin/contracts/:id')
  @RequirePermission('billing.contract.manage', { minScope: 'all' })
  update(
    @Param('id', id) contractId: string,
    @Body(withVersion) body: ContractRequest & { version: number },
  ): Promise<ContractItem> {
    return this.contracts.update(contractId, body);
  }

  @Delete('admin/contracts/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('billing.contract.manage', { minScope: 'all' })
  remove(@Param('id', id) contractId: string): Promise<void> {
    return this.contracts.remove(contractId);
  }

  @Get('client/contracts')
  @RequirePermission('billing.contract.read')
  mine(): Promise<ContractItem[]> {
    return this.contracts.mine();
  }
}
