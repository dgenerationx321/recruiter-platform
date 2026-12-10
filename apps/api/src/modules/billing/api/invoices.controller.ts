import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import {
  type BillingProfile,
  BillingProfileSchema,
  type CreditNoteRequest,
  CreditNoteRequestSchema,
  type DraftInvoiceRequest,
  DraftInvoiceRequestSchema,
  type ExportInvoicesRequest,
  ExportInvoicesRequestSchema,
  type ExportJobItem,
  type InvoiceDetail,
  type InvoiceListQuery,
  InvoiceListQuerySchema,
  type InvoicePage,
  type RecordPaymentRequest,
  RecordPaymentRequestSchema,
  type RevenueSummary,
  UlidSchema,
  type UpdateDraftRequest,
  UpdateDraftRequestSchema,
  VersionRequestSchema,
} from '@recruit/contracts';
import { RequestContext, ZodPipe } from '@recruit/server-core';
import { RequirePermission } from '../../iam';
import { SettingsService } from '../../settings';
import { ExportInvoicesUseCase } from '../application/export-invoices.usecase';
import { InvoicesUseCase } from '../application/invoices.usecase';

const id = new ZodPipe(UlidSchema);
const version = new ZodPipe(VersionRequestSchema);

/** FR-ADM-09: finance's invoices, payments, credit notes and revenue summary. */
@Controller('admin')
export class InvoicesController {
  constructor(
    private readonly invoices: InvoicesUseCase,
    private readonly settings: SettingsService,
    private readonly exportInvoices: ExportInvoicesUseCase,
  ) {}

  /** FR-PLT-07: the invoice register as a spreadsheet, built in the background. */
  @Post('invoices/export')
  @RequirePermission('billing.invoice.read', { minScope: 'all' })
  export(
    @Body(new ZodPipe(ExportInvoicesRequestSchema)) body: ExportInvoicesRequest,
  ): Promise<ExportJobItem> {
    return this.exportInvoices.execute(body);
  }

  @Get('invoices')
  @RequirePermission('billing.invoice.read', { minScope: 'all' })
  list(@Query(new ZodPipe(InvoiceListQuerySchema)) query: InvoiceListQuery): Promise<InvoicePage> {
    return this.invoices.list(query);
  }

  @Get('invoices/revenue')
  @RequirePermission('billing.invoice.read', { minScope: 'all' })
  revenue(): Promise<RevenueSummary> {
    return this.invoices.revenue();
  }

  @Get('invoices/:id')
  @RequirePermission('billing.invoice.read', { minScope: 'all' })
  get(@Param('id', id) invoiceId: string): Promise<InvoiceDetail> {
    return this.invoices.get(invoiceId);
  }

  @Post('orgs/:id/invoices')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  create(
    @Param('id', id) clientOrgId: string,
    @Body(new ZodPipe(DraftInvoiceRequestSchema)) body: DraftInvoiceRequest,
  ): Promise<InvoiceDetail> {
    return this.invoices.createDraft(clientOrgId, body);
  }

  @Put('invoices/:id')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  update(
    @Param('id', id) invoiceId: string,
    @Body(new ZodPipe(UpdateDraftRequestSchema)) body: UpdateDraftRequest,
  ): Promise<InvoiceDetail> {
    return this.invoices.updateDraft(invoiceId, body);
  }

  @Post('invoices/:id/issue')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  issue(
    @Param('id', id) invoiceId: string,
    @Body(version) body: { version: number },
  ): Promise<InvoiceDetail> {
    return this.invoices.issue(invoiceId, body.version);
  }

  @Post('invoices/:id/cancel')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  cancel(
    @Param('id', id) invoiceId: string,
    @Body(version) body: { version: number },
  ): Promise<InvoiceDetail> {
    return this.invoices.cancel(invoiceId, body.version);
  }

  @Post('invoices/:id/payments')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  pay(
    @Param('id', id) invoiceId: string,
    @Body(new ZodPipe(RecordPaymentRequestSchema)) body: RecordPaymentRequest,
  ): Promise<InvoiceDetail> {
    return this.invoices.recordPayment(invoiceId, body);
  }

  @Post('invoices/:id/credit-notes')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  credit(
    @Param('id', id) invoiceId: string,
    @Body(new ZodPipe(CreditNoteRequestSchema)) body: CreditNoteRequest,
  ): Promise<InvoiceDetail> {
    return this.invoices.creditNote(invoiceId, body);
  }

  @Get('billing-profile')
  @RequirePermission('billing.invoice.read', { minScope: 'all' })
  profile(): Promise<BillingProfile | null> {
    return this.settings.getBillingProfile();
  }

  @Put('billing-profile')
  @RequirePermission('billing.invoice.manage', { minScope: 'all' })
  updateProfile(
    @Body(new ZodPipe(BillingProfileSchema)) body: BillingProfile,
  ): Promise<BillingProfile> {
    return this.settings.updateBillingProfile(body);
  }
}

/** FR-CLI-13: a client's own issued invoices. */
@Controller('client/invoices')
export class ClientInvoicesController {
  constructor(private readonly invoices: InvoicesUseCase) {}

  @Get()
  @RequirePermission('billing.invoice.read')
  list(@Query(new ZodPipe(InvoiceListQuerySchema)) query: InvoiceListQuery): Promise<InvoicePage> {
    return this.invoices.list(query, clientOrg());
  }

  @Get(':id')
  @RequirePermission('billing.invoice.read')
  get(@Param('id', id) invoiceId: string): Promise<InvoiceDetail> {
    return this.invoices.get(invoiceId, clientOrg());
  }
}

/** Client users always read within their own organization. */
function clientOrg(): string {
  const { orgId } = RequestContext.requireActor();
  return orgId ?? '-';
}
