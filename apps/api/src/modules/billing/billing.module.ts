import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { ContractsController } from './api/contracts.controller';
import { ContractDirectory } from './application/contract-directory.service';
import { ContractsUseCase } from './application/contracts.usecase';

/** Billing (FR-ADM-02, FR-ADM-09): client contracts, and later invoices and payments. */
@Module({
  imports: [IamModule, ActivityAuditModule, OrganizationsModule],
  controllers: [ContractsController],
  providers: [ContractsUseCase, ContractDirectory],
  exports: [ContractDirectory],
})
export class BillingModule {}
