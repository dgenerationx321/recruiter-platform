import { Injectable } from '@nestjs/common';
import {
  addDays,
  AGEING_BUCKETS,
  AGEING_LABEL,
  ageingBucket,
  type CreditNoteRequest,
  documentNumber,
  type DraftInvoiceRequest,
  gstSplit,
  type InvoiceDetail,
  type InvoiceListQuery,
  type InvoicePage,
  type InvoiceStatus,
  invoiceTotals,
  istToday,
  newId,
  type RecordPaymentRequest,
  type RevenueSummary,
  SAC_RECRUITMENT,
  type UpdateDraftRequest,
  type PaymentLinkStatus,
} from '@recruit/contracts';
import type { Prisma } from '@recruit/db';
import { RequestContext } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { ClientDirectory } from '../../organizations';
import { SettingsService } from '../../settings';
import { InvoiceErrors } from '../domain/invoice-errors';
import {
  canCancel,
  canCredit,
  canTakePayment,
  isDraft,
  settledStatus,
} from '../domain/invoice-rules';
import { type InvoiceFull, InvoicesRepository } from '../infra/invoices.repository';
import { RazorpayClient } from '../infra/razorpay.client';
import { ContractDirectory } from './contract-directory.service';
import { dbDay, type InvoiceSnapshot, isoDay, toDetail, toSummary } from './invoice-views';

const DEFAULT_PAYMENT_TERMS_DAYS = 30;
const paise = (rupees: number) => Math.round(rupees * 100);

/**
 * FR-ADM-09: drafts, issuing with GST and a gap-free number, payments and credit notes.
 * Clients see their issued invoices (FR-CLI-13).
 */
@Injectable()
export class InvoicesUseCase {
  constructor(
    private readonly repository: InvoicesRepository,
    private readonly clients: ClientDirectory,
    private readonly settings: SettingsService,
    private readonly contracts: ContractDirectory,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
    private readonly razorpay: RazorpayClient,
  ) {}

  async list(query: InvoiceListQuery, clientOrgId?: string): Promise<InvoicePage> {
    const today = istToday();
    const where: Prisma.InvoiceWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(clientOrgId ? { clientOrgId, status: query.status ?? { not: 'draft' } } : {}),
      ...(!clientOrgId && query.clientOrgId ? { clientOrgId: query.clientOrgId } : {}),
      ...(query.overdue
        ? { status: { in: ['issued', 'partially_paid'] }, dueDate: { lt: dbDay(today) } }
        : {}),
    };
    if (clientOrgId && query.status === 'draft') return { items: [], total: 0, ...pageOf(query) };
    const { rows, total } = await this.repository.page(where, query.page, query.pageSize);
    const names = await this.clients.findMany(rows.map((r) => r.clientOrgId));
    return {
      items: rows.map((r) => toSummary(r, names.get(r.clientOrgId)?.name ?? 'Client', today)),
      total,
      ...pageOf(query),
    };
  }

  async get(id: string, clientOrgId?: string): Promise<InvoiceDetail> {
    const row = await this.repository.find(id);
    if (!row || (clientOrgId && (row.clientOrgId !== clientOrgId || row.status === 'draft'))) {
      throw InvoiceErrors.notFound();
    }
    return this.detail(row);
  }

  async createDraft(clientOrgId: string, input: DraftInvoiceRequest): Promise<InvoiceDetail> {
    if (!(await this.clients.find(clientOrgId))) throw InvoiceErrors.notFound();
    const { userId } = RequestContext.requireActor();
    const id = newId();
    const states = await this.states(clientOrgId);
    const amounts = input.lines.map((l) => paise(l.amountRupees));
    await this.repository.transaction(async (tx) => {
      await tx.invoice.create({
        data: {
          id,
          orgId: await this.clients.platformOrgId(),
          clientOrgId,
          kind: input.kind,
          ...money(invoiceTotals(amounts, states.supplier, states.placeOfSupply)),
          supplierState: states.supplier,
          placeOfSupply: states.placeOfSupply,
          notes: input.notes,
          createdBy: userId,
          items: { create: lines(input) },
        },
      });
      await this.audit.record(
        {
          action: 'billing.invoice.drafted',
          entityType: 'invoice',
          entityId: id,
          orgId: clientOrgId,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async updateDraft(id: string, input: UpdateDraftRequest): Promise<InvoiceDetail> {
    const row = await this.load(id);
    if (!isDraft(row.status as InvoiceStatus))
      throw InvoiceErrors.notNow('Only a draft can be edited');
    const states = await this.states(row.clientOrgId);
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      await this.bump(tx, row, input.version, {
        kind: input.kind,
        notes: input.notes,
        supplierState: states.supplier,
        placeOfSupply: states.placeOfSupply,
        ...money(
          invoiceTotals(
            input.lines.map((l) => paise(l.amountRupees)),
            states.supplier,
            states.placeOfSupply,
          ),
        ),
        updatedBy: userId,
      });
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceItem.createMany({ data: lines(input).map((l) => ({ ...l, invoiceId: id })) });
      await this.audit.record(
        {
          action: 'billing.invoice.updated',
          entityType: 'invoice',
          entityId: id,
          orgId: row.clientOrgId,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Numbers the invoice, fixes GST by place of supply and sets the due date from the contract. */
  async issue(id: string, version: number): Promise<InvoiceDetail> {
    const row = await this.load(id);
    if (!isDraft(row.status as InvoiceStatus))
      throw InvoiceErrors.notNow('This invoice is already issued');
    const snapshot = await this.snapshot(row.clientOrgId);
    if (!snapshot.supplier) throw InvoiceErrors.profileMissing();
    if (!snapshot.buyer.address) throw InvoiceErrors.addressMissing();
    const supplierState = snapshot.supplier.address.state;
    const placeOfSupply = snapshot.buyer.address.state;
    const today = istToday();
    const contract = await this.contracts.activeOn(row.clientOrgId, today);
    const terms = contract?.paymentTermsDays ?? DEFAULT_PAYMENT_TERMS_DAYS;
    const totals = invoiceTotals(
      row.items.map((i) => Number(i.amountPaise)),
      supplierState,
      placeOfSupply,
    );
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      const prefix = snapshot.supplier?.invoicePrefix ?? 'INV';
      const seq = await this.repository.nextNumber(
        documentNumber(prefix, today, 0).slice(0, -5),
        tx,
      );
      const invoiceNo = documentNumber(prefix, today, seq);
      await this.bump(tx, row, version, {
        status: 'issued',
        invoiceNo,
        issueDate: dbDay(today),
        dueDate: dbDay(addDays(today, terms)),
        supplierState,
        placeOfSupply,
        contractId: row.contractId ?? contract?.id ?? null,
        ...money(totals),
        snapshot: snapshot as unknown as Prisma.InputJsonObject,
        updatedBy: userId,
      });
      await this.audit.record(
        {
          action: 'billing.invoice.issued',
          entityType: 'invoice',
          entityId: id,
          orgId: row.clientOrgId,
          after: { invoiceNo, totalPaise: totals.totalPaise },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'invoice.issued',
        aggregateType: 'invoice',
        aggregateId: id,
        payload: { v: 1, invoiceId: id },
      });
    });
    return this.get(id);
  }

  async cancel(id: string, version: number): Promise<InvoiceDetail> {
    const row = await this.load(id);
    if (!canCancel(row.status as InvoiceStatus, Number(row.paidPaise), Number(row.creditedPaise))) {
      throw InvoiceErrors.notNow('Raise a credit note instead: money has been paid or credited');
    }
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      await this.bump(tx, row, version, { status: 'cancelled', updatedBy: userId });
      await this.audit.record(
        {
          action: 'billing.invoice.cancelled',
          entityType: 'invoice',
          entityId: id,
          orgId: row.clientOrgId,
        },
        tx,
      );
    });
    return this.get(id);
  }

  async recordPayment(id: string, input: RecordPaymentRequest): Promise<InvoiceDetail> {
    const amount = paise(input.amountRupees);
    const { userId } = RequestContext.requireActor();
    await this.repository.transaction(async (tx) => {
      const row = await this.locked(id, tx);
      if (!canTakePayment(row.status as InvoiceStatus)) {
        throw InvoiceErrors.notNow(
          'Payments are recorded against issued invoices that are not yet paid',
        );
      }
      const total = Number(row.totalPaise);
      const paid = Number(row.paidPaise) + amount;
      const credited = Number(row.creditedPaise);
      if (paid + credited > total) throw InvoiceErrors.tooMuch('More than is owed on this invoice');
      const paymentId = newId();
      await tx.payment.create({
        data: {
          id: paymentId,
          orgId: row.orgId,
          invoiceId: id,
          amountPaise: BigInt(amount),
          receivedOn: dbDay(input.receivedOn),
          method: input.method,
          reference: input.reference,
          createdBy: userId,
        },
      });
      await tx.invoice.update({
        where: { id },
        data: {
          paidPaise: BigInt(paid),
          status: settledStatus(total, paid, credited),
          version: { increment: 1 },
          updatedBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'billing.payment.recorded',
          entityType: 'invoice',
          entityId: id,
          orgId: row.clientOrgId,
          after: { amountPaise: amount, receivedOn: input.receivedOn, method: input.method },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'payment.recorded',
        aggregateType: 'invoice',
        aggregateId: id,
        payload: { v: 1, invoiceId: id, paymentId },
      });
    });
    return this.get(id);
  }

  /**
   * A payment the gateway confirmed (Razorpay). Recorded once per gateway payment id, whatever
   * the number of webhook deliveries; never more than is owed.
   */
  async recordOnlinePayment(
    invoiceId: string,
    amountPaise: number,
    reference: string,
    createdBy: string,
  ): Promise<'recorded' | 'duplicate' | 'not_open'> {
    return this.repository.transaction(async (tx) => {
      const row = await this.locked(invoiceId, tx);
      if (await tx.payment.findFirst({ where: { invoiceId, reference } })) return 'duplicate';
      if (!canTakePayment(row.status as InvoiceStatus)) return 'not_open';
      const total = Number(row.totalPaise);
      const credited = Number(row.creditedPaise);
      const take = Math.min(amountPaise, total - Number(row.paidPaise) - credited);
      if (take <= 0) return 'not_open';
      const paid = Number(row.paidPaise) + take;
      const paymentId = newId();
      await tx.payment.create({
        data: {
          id: paymentId,
          orgId: row.orgId,
          invoiceId,
          amountPaise: BigInt(take),
          receivedOn: dbDay(istToday()),
          method: 'online',
          reference,
          createdBy,
        },
      });
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          paidPaise: BigInt(paid),
          status: settledStatus(total, paid, credited),
          version: { increment: 1 },
        },
      });
      await this.audit.record(
        {
          action: 'billing.payment.recorded',
          entityType: 'invoice',
          entityId: invoiceId,
          orgId: row.clientOrgId,
          actorId: null,
          actorType: 'system',
          after: { amountPaise: take, method: 'online', gateway: 'razorpay', reference },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'payment.recorded',
        aggregateType: 'invoice',
        aggregateId: invoiceId,
        payload: { v: 1, invoiceId, paymentId },
      });
      return 'recorded';
    });
  }

  /** Reverses part of an invoice (a replacement not delivered, a fee renegotiated), with its GST. */
  async creditNote(id: string, input: CreditNoteRequest): Promise<InvoiceDetail> {
    const taxable = paise(input.amountRupees);
    const { userId } = RequestContext.requireActor();
    const today = istToday();
    const prefix = 'CN';
    await this.repository.transaction(async (tx) => {
      const row = await this.locked(id, tx);
      if (!canCredit(row.status as InvoiceStatus)) {
        throw InvoiceErrors.notNow('Credit notes are raised against issued invoices');
      }
      const gst = gstSplit(taxable, row.supplierState, row.placeOfSupply);
      const totalCredit = taxable + gst.cgstPaise + gst.sgstPaise + gst.igstPaise;
      const total = Number(row.totalPaise);
      const credited = Number(row.creditedPaise) + totalCredit;
      if (credited > total) throw InvoiceErrors.tooMuch('More than the invoice is worth');
      const seq = await this.repository.nextNumber(
        documentNumber(prefix, today, 0).slice(0, -5),
        tx,
      );
      await tx.creditNote.create({
        data: {
          id: newId(),
          orgId: row.orgId,
          invoiceId: id,
          creditNo: documentNumber(prefix, today, seq),
          amountPaise: BigInt(taxable),
          cgstPaise: BigInt(gst.cgstPaise),
          sgstPaise: BigInt(gst.sgstPaise),
          igstPaise: BigInt(gst.igstPaise),
          totalPaise: BigInt(totalCredit),
          reason: input.reason,
          issuedOn: dbDay(today),
          createdBy: userId,
        },
      });
      await tx.invoice.update({
        where: { id },
        data: {
          creditedPaise: BigInt(credited),
          status: settledStatus(total, Number(row.paidPaise), credited),
          version: { increment: 1 },
          updatedBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'billing.credit_note.issued',
          entityType: 'invoice',
          entityId: id,
          orgId: row.clientOrgId,
          after: { totalPaise: totalCredit, reason: input.reason },
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Report 15: invoiced, collected, credited, outstanding and ageing, by client. */
  async revenue(): Promise<RevenueSummary> {
    const today = istToday();
    const rows = await this.repository.billed();
    const ageing = new Map(AGEING_BUCKETS.map((b) => [b, 0]));
    const byClient = new Map<string, { invoiced: number; outstanding: number }>();
    let invoiced = 0;
    let collected = 0;
    let credited = 0;
    for (const r of rows) {
      const total = Number(r.totalPaise);
      const owed = Math.max(0, total - Number(r.paidPaise) - Number(r.creditedPaise));
      invoiced += total;
      collected += Number(r.paidPaise);
      credited += Number(r.creditedPaise);
      if (owed > 0 && r.dueDate) {
        const bucket = ageingBucket(isoDay(r.dueDate), today);
        ageing.set(bucket, (ageing.get(bucket) ?? 0) + owed);
      }
      const c = byClient.get(r.clientOrgId) ?? { invoiced: 0, outstanding: 0 };
      c.invoiced += total;
      c.outstanding += owed;
      byClient.set(r.clientOrgId, c);
    }
    const names = await this.clients.findMany([...byClient.keys()]);
    return {
      invoicedPaise: invoiced,
      collectedPaise: collected,
      creditedPaise: credited,
      outstandingPaise: invoiced - collected - credited,
      ageing: AGEING_BUCKETS.map((b) => ({
        bucket: b,
        label: AGEING_LABEL[b],
        paise: ageing.get(b) ?? 0,
      })),
      byClient: [...byClient.entries()]
        .map(([id, c]) => ({
          id,
          name: names.get(id)?.name ?? 'Client',
          outstandingPaise: c.outstanding,
          invoicedPaise: c.invoiced,
        }))
        .sort(
          (a, b) => b.outstandingPaise - a.outstandingPaise || b.invoicedPaise - a.invoicedPaise,
        ),
    };
  }

  private async load(id: string): Promise<InvoiceFull> {
    const row = await this.repository.find(id);
    if (!row) throw InvoiceErrors.notFound();
    return row;
  }

  /** Locks the invoice row so concurrent payments and credits cannot overshoot the total. */
  private async locked(id: string, tx: Prisma.TransactionClient) {
    await tx.$queryRaw`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`;
    const row = await tx.invoice.findUnique({ where: { id } });
    if (!row) throw InvoiceErrors.notFound();
    return row;
  }

  private async bump(
    tx: Prisma.TransactionClient,
    row: InvoiceFull,
    version: number,
    data: Prisma.InvoiceUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.invoice.updateMany({
      where: { id: row.id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw InvoiceErrors.changed();
  }

  private async detail(row: InvoiceFull): Promise<InvoiceDetail> {
    const name = (await this.clients.find(row.clientOrgId))?.name ?? 'Client';
    const live = row.snapshot ? null : await this.snapshot(row.clientOrgId);
    const link = await this.repository.db.paymentLink.findFirst({
      where: { invoiceId: row.id },
      orderBy: { createdAt: 'desc' },
    });
    return toDetail(row, name, istToday(), live ?? (row.snapshot as unknown as InvoiceSnapshot), {
      enabled: this.razorpay.enabled,
      link: link
        ? {
            url: link.url,
            status: link.status as PaymentLinkStatus,
            amountPaise: Number(link.amountPaise),
            createdAt: link.createdAt.toISOString(),
            paidAt: link.paidAt?.toISOString() ?? null,
          }
        : null,
    });
  }

  private async snapshot(clientOrgId: string): Promise<InvoiceSnapshot> {
    const [supplier, buyer] = await Promise.all([
      this.settings.getBillingProfile(),
      this.clients.billingInfo(clientOrgId),
    ]);
    return {
      supplier,
      buyer: {
        legalName: buyer?.legalName ?? 'Client',
        gstin: buyer?.gstin ?? null,
        address: buyer?.address ?? null,
      },
    };
  }

  private async states(clientOrgId: string) {
    const s = await this.snapshot(clientOrgId);
    return {
      supplier: s.supplier?.address.state ?? null,
      placeOfSupply: s.buyer.address?.state ?? null,
    };
  }
}

const pageOf = (q: InvoiceListQuery) => ({ page: q.page, pageSize: q.pageSize });

function lines(input: DraftInvoiceRequest) {
  return input.lines.map((l, position) => ({
    position,
    description: l.description,
    sac: SAC_RECRUITMENT,
    amountPaise: BigInt(paise(l.amountRupees)),
  }));
}

function money(t: ReturnType<typeof invoiceTotals>) {
  return {
    subtotalPaise: BigInt(t.subtotalPaise),
    cgstPaise: BigInt(t.cgstPaise),
    sgstPaise: BigInt(t.sgstPaise),
    igstPaise: BigInt(t.igstPaise),
    totalPaise: BigInt(t.totalPaise),
  };
}
