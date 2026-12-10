import { Module } from '@nestjs/common';
import { ActivityAuditModule } from '../activity-audit';
import { IamModule } from '../iam';
import { OrganizationsModule } from '../organizations';
import { SettingsModule } from '../settings';
import { ContractsController } from './api/contracts.controller';
import { ClientInvoicesController, InvoicesController } from './api/invoices.controller';
import { ContractDirectory } from './application/contract-directory.service';
import { ContractsUseCase } from './application/contracts.usecase';
import { InvoiceDrafts } from './application/invoice-drafts.service';
import { ExportInvoicesUseCase } from './application/export-invoices.usecase';
import { InvoicesUseCase } from './application/invoices.usecase';
import { ExportsModule } from '../exports';
import { InvoicesRepository } from './infra/invoices.repository';

/** Billing (FR-ADM-02, FR-ADM-09, FR-CLI-13): contracts, invoices, payments, credit notes. */
@Module({
  imports: [IamModule, ActivityAuditModule, OrganizationsModule, SettingsModule, ExportsModule],
  controllers: [ContractsController, InvoicesController, ClientInvoicesController],
  providers: [
    ContractsUseCase,
    ContractDirectory,
    InvoicesUseCase,
    InvoicesRepository,
    InvoiceDrafts,
    ExportInvoicesUseCase,
  ],
  exports: [ContractDirectory, InvoiceDrafts],
})
export class BillingModule {}
