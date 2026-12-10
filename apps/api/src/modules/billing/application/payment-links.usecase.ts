import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  addDays,
  canTakeOnlinePayment,
  type InvoiceDetail,
  istToday,
  newId,
} from '@recruit/contracts';
import { AppError, RequestContext } from '@recruit/server-core';
import { AuditService } from '../../activity-audit';
import { InvoiceErrors } from '../domain/invoice-errors';
import { InvoicesRepository } from '../infra/invoices.repository';
import { RazorpayClient, RazorpayError } from '../infra/razorpay.client';
import { InvoicesUseCase } from './invoices.usecase';

interface RazorpayWebhook {
  event?: string;
  payload?: {
    payment_link?: { entity?: { id?: string } };
    payment?: { entity?: { id?: string; amount?: number } };
  };
}

/**
 * Online payment of invoices through Razorpay payment links. Finance makes a link for the
 * balance; the client pays; Razorpay's signed webhook records the payment once. Off unless the
 * Razorpay keys are set.
 */
@Injectable()
export class PaymentLinksUseCase {
  private readonly logger = new Logger(PaymentLinksUseCase.name);

  constructor(
    private readonly repository: InvoicesRepository,
    private readonly invoices: InvoicesUseCase,
    private readonly razorpay: RazorpayClient,
    private readonly audit: AuditService,
  ) {}

  async create(invoiceId: string): Promise<InvoiceDetail> {
    if (!this.razorpay.enabled) {
      throw new AppError('PAYMENTS_NOT_CONFIGURED', 'Online payments are not set up on this site', {
        status: HttpStatus.CONFLICT,
      });
    }
    const { userId } = RequestContext.requireActor();
    const detail = await this.invoices.get(invoiceId);
    if (!canTakeOnlinePayment(detail.status, detail.balancePaise)) {
      throw InvoiceErrors.notNow('A payment link is for an issued invoice with money still due');
    }
    const db = this.repository.db;
    // One live link per invoice: an older one stops working.
    const open = await db.paymentLink.findMany({ where: { invoiceId, status: 'created' } });
    for (const old of open) await this.razorpay.cancelLink(old.externalId);
    const today = istToday();
    const due = detail.dueDate && detail.dueDate > today ? detail.dueDate : today;
    let link;
    try {
      link = await this.razorpay.createLink({
        amountPaise: detail.balancePaise,
        referenceId: detail.invoiceNo ?? detail.id,
        description:
          `Invoice ${detail.invoiceNo ?? ''} from ${detail.supplier?.legalName ?? 'us'}`.trim(),
        customer: { name: detail.buyer.legalName, email: null },
        expireBy: new Date(`${addDays(due, 30)}T18:29:59.000Z`),
      });
    } catch (error) {
      throw new AppError(
        'PAYMENT_LINK_FAILED',
        error instanceof RazorpayError ? error.message : 'Razorpay could not make the link',
        { status: HttpStatus.BAD_GATEWAY },
      );
    }
    await this.repository.transaction(async (tx) => {
      await tx.paymentLink.updateMany({
        where: { invoiceId, status: 'created' },
        data: { status: 'cancelled' },
      });
      await tx.paymentLink.create({
        data: {
          id: newId(),
          invoiceId,
          externalId: link.id,
          url: link.url,
          amountPaise: BigInt(detail.balancePaise),
          createdBy: userId,
        },
      });
      await this.audit.record(
        {
          action: 'billing.payment_link.created',
          entityType: 'invoice',
          entityId: invoiceId,
          orgId: detail.client.id,
          after: { amountPaise: detail.balancePaise, externalId: link.id },
        },
        tx,
      );
    });
    return this.invoices.get(invoiceId);
  }

  /** Razorpay's webhook. Unsigned or unknown events change nothing. */
  async webhook(raw: Buffer | undefined, signature: string | undefined): Promise<void> {
    if (!raw || !this.razorpay.verifyWebhook(raw, signature)) {
      throw new AppError('WEBHOOK_SIGNATURE_INVALID', 'Signature check failed', {
        status: HttpStatus.UNAUTHORIZED,
      });
    }
    const body = JSON.parse(raw.toString('utf8')) as RazorpayWebhook;
    const linkId = body.payload?.payment_link?.entity?.id;
    if (!linkId) return;
    const db = this.repository.db;
    const link = await db.paymentLink.findUnique({ where: { externalId: linkId } });
    if (!link) return;
    if (body.event === 'payment_link.paid') {
      const payment = body.payload?.payment?.entity;
      if (!payment?.id || !payment.amount) return;
      const outcome = await this.invoices.recordOnlinePayment(
        link.invoiceId,
        payment.amount,
        payment.id,
        link.createdBy,
      );
      await db.paymentLink.update({
        where: { id: link.id },
        data: { status: 'paid', paidAt: link.paidAt ?? new Date() },
      });
      if (outcome === 'not_open') {
        this.logger.warn(
          { invoiceId: link.invoiceId, paymentId: payment.id },
          'Paid link for a closed invoice',
        );
      }
    } else if (body.event === 'payment_link.cancelled' || body.event === 'payment_link.expired') {
      await db.paymentLink.updateMany({
        where: { id: link.id, status: 'created' },
        data: { status: body.event === 'payment_link.cancelled' ? 'cancelled' : 'expired' },
      });
    }
  }
}
