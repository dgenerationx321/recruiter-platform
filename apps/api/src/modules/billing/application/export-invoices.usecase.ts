import { Injectable } from '@nestjs/common';
import type { ExportInvoicesRequest, ExportJobItem } from '@recruit/contracts';
import { ExportJobs } from '../../exports';
import { ClientDirectory } from '../../organizations';

/** FR-PLT-07: finance's invoice register as a spreadsheet, for the accountant. */
@Injectable()
export class ExportInvoicesUseCase {
  constructor(
    private readonly clients: ClientDirectory,
    private readonly exports: ExportJobs,
  ) {}

  async execute(request: ExportInvoicesRequest): Promise<ExportJobItem> {
    const client = request.clientOrgId ? await this.clients.find(request.clientOrgId) : null;
    const label = ['Invoices', client?.name, request.status?.replace('_', ' ')]
      .filter(Boolean)
      .join(': ');
    return this.exports.start({
      orgId: await this.clients.platformOrgId(),
      label,
      params: { kind: 'invoices', status: request.status, clientOrgId: request.clientOrgId },
      totalRows: null,
      audit: { ...request },
    });
  }
}
