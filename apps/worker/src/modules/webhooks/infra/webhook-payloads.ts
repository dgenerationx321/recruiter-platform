import { Injectable } from '@nestjs/common';
import type { EventPayload, WebhookEvent } from '@recruit/contracts';
import { InjectEnv } from '@recruit/server-core';
import type { WorkerEnv } from '../../../config/env';
import { PrismaService } from '../../../infra/infra.module';

type Data = Record<string, unknown>;

const day = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);
const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

/**
 * What each webhook says (`data` in the envelope). Read when the event is handled, so it shows
 * the record as it is then. Candidate contact details never leave in a webhook; lead contacts
 * do, because syncing them is what a CRM is for.
 */
@Injectable()
export class WebhookPayloads {
  constructor(
    private readonly prisma: PrismaService,
    @InjectEnv() private readonly env: WorkerEnv,
  ) {}

  /** Null when the record is gone (e.g. erased); nothing is sent then. */
  async build(event: WebhookEvent, payload: EventPayload<WebhookEvent>): Promise<Data | null> {
    const p = payload as Record<string, unknown>;
    switch (event) {
      case 'lead.created':
      case 'lead.updated':
      case 'lead.converted':
        return this.lead(String(p.leadId), event === 'lead.updated' ? String(p.stageFrom) : null);
      case 'job.published':
        return this.job(String(p.jobId));
      case 'application.created':
        return this.application(String(p.applicationId), null);
      case 'application.stage_changed':
        return this.application(
          String(p.applicationId),
          (p.from as { stage: string; status: string } | undefined) ?? null,
        );
      case 'submission.created':
      case 'submission.decided':
        return this.submission(String(p.submissionId));
      case 'offer.made':
        return this.offer(String(p.offerId));
      case 'joining.recorded':
        return this.joining(String(p.joiningId));
      case 'invoice.issued':
        return this.invoice(String(p.invoiceId), null);
      case 'payment.recorded':
        return this.invoice(String(p.invoiceId), String(p.paymentId));
    }
  }

  private async lead(id: string, stageFrom: string | null): Promise<Data | null> {
    const l = await this.prisma.client.lead.findFirst({ where: { id, deletedAt: null } });
    if (!l) return null;
    const owner = l.ownerId
      ? await this.prisma.client.user.findUnique({
          where: { id: l.ownerId },
          select: { fullName: true, email: true },
        })
      : null;
    return {
      lead: {
        id: l.id,
        companyName: l.companyName,
        contactName: l.contactName,
        email: l.email,
        phone: l.phone,
        city: l.city,
        openings: l.openings,
        hiringNeeds: l.hiringNeeds,
        source: l.source,
        stage: l.stage,
        lostReason: l.lostReason,
        nextFollowUpOn: day(l.nextFollowUpOn),
        owner: owner ? { name: owner.fullName, email: owner.email } : null,
        clientId: l.convertedOrgId,
        createdAt: iso(l.createdAt),
        updatedAt: iso(l.updatedAt),
      },
      ...(stageFrom !== null ? { previousStage: stageFrom } : {}),
    };
  }

  private async clientName(id: string): Promise<string | null> {
    const org = await this.prisma.client.organization.findUnique({
      where: { id },
      select: { name: true },
    });
    return org?.name ?? null;
  }

  private async job(id: string): Promise<Data | null> {
    const j = await this.prisma.client.job.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        status: true,
        visibility: true,
        slug: true,
        openings: true,
        publishedAt: true,
        clientOrgId: true,
      },
    });
    if (!j) return null;
    return {
      job: {
        id: j.id,
        title: j.title,
        status: j.status,
        openings: j.openings,
        client: { id: j.clientOrgId, name: await this.clientName(j.clientOrgId) },
        publishedAt: iso(j.publishedAt),
        // Only public jobs have a page on the job board.
        url:
          j.visibility === 'public'
            ? new URL(`/jobs/${j.slug}`, this.env.CANDIDATE_APP_URL).toString()
            : null,
      },
    };
  }

  private async applicationRef(id: string) {
    const a = await this.prisma.client.application.findUnique({
      where: { id },
      select: {
        id: true,
        stage: true,
        status: true,
        source: true,
        appliedAt: true,
        clientOrgId: true,
        job: { select: { id: true, title: true } },
        candidate: { select: { id: true, fullName: true } },
      },
    });
    if (!a) return null;
    return {
      id: a.id,
      stage: a.stage,
      status: a.status,
      source: a.source,
      appliedAt: iso(a.appliedAt),
      job: { id: a.job.id, title: a.job.title },
      client: { id: a.clientOrgId, name: await this.clientName(a.clientOrgId) },
      candidate: { id: a.candidate.id, name: a.candidate.fullName },
    };
  }

  private async application(
    id: string,
    from: { stage: string; status: string } | null,
  ): Promise<Data | null> {
    const application = await this.applicationRef(id);
    if (!application) return null;
    return { application, ...(from ? { previous: from } : {}) };
  }

  private async submission(id: string): Promise<Data | null> {
    const s = await this.prisma.client.submission.findUnique({
      where: { id },
      select: {
        id: true,
        applicationId: true,
        clientStatus: true,
        createdAt: true,
        decidedAt: true,
      },
    });
    if (!s) return null;
    return {
      submission: {
        id: s.id,
        clientStatus: s.clientStatus,
        submittedAt: iso(s.createdAt),
        decidedAt: iso(s.decidedAt),
      },
      application: await this.applicationRef(s.applicationId),
    };
  }

  private async offer(id: string): Promise<Data | null> {
    const o = await this.prisma.client.offer.findUnique({
      where: { id },
      select: {
        id: true,
        applicationId: true,
        status: true,
        offeredCtcPaise: true,
        offerDate: true,
        expectedJoiningDate: true,
      },
    });
    if (!o) return null;
    return {
      offer: {
        id: o.id,
        status: o.status,
        offeredCtcPaise: Number(o.offeredCtcPaise),
        offerDate: day(o.offerDate),
        expectedJoiningDate: day(o.expectedJoiningDate),
      },
      application: await this.applicationRef(o.applicationId),
    };
  }

  private async joining(id: string): Promise<Data | null> {
    const j = await this.prisma.client.joining.findUnique({
      where: { id },
      select: { id: true, applicationId: true, status: true, joinedOn: true },
    });
    if (!j) return null;
    return {
      joining: { id: j.id, status: j.status, joinedOn: day(j.joinedOn) },
      application: await this.applicationRef(j.applicationId),
    };
  }

  private async invoice(id: string, paymentId: string | null): Promise<Data | null> {
    const i = await this.prisma.client.invoice.findUnique({ where: { id } });
    if (!i) return null;
    const payment = paymentId
      ? await this.prisma.client.payment.findUnique({ where: { id: paymentId } })
      : null;
    const balance = Number(i.totalPaise) - Number(i.paidPaise) - Number(i.creditedPaise);
    return {
      invoice: {
        id: i.id,
        invoiceNo: i.invoiceNo,
        kind: i.kind,
        status: i.status,
        client: { id: i.clientOrgId, name: await this.clientName(i.clientOrgId) },
        issueDate: day(i.issueDate),
        dueDate: day(i.dueDate),
        currency: 'INR',
        subtotalPaise: Number(i.subtotalPaise),
        taxPaise: Number(i.cgstPaise + i.sgstPaise + i.igstPaise),
        totalPaise: Number(i.totalPaise),
        paidPaise: Number(i.paidPaise),
        balancePaise: Math.max(0, balance),
      },
      ...(payment
        ? {
            payment: {
              id: payment.id,
              amountPaise: Number(payment.amountPaise),
              receivedOn: day(payment.receivedOn),
              method: payment.method,
              reference: payment.reference,
            },
          }
        : {}),
    };
  }
}
