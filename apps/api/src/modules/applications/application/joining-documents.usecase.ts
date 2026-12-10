import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type CandidateOfferResponse,
  canUploadJoiningDocs,
  type FileDownload,
  JOINING_DOC_LIMITS,
  type JoiningDocType,
  type JoiningDocumentItem,
  type MyApplication,
  newId,
  type OfferStatus,
} from '@recruit/contracts';
import { AppError } from '@recruit/server-core';
import { OutboxService } from '../../../infra/outbox.service';
import { AuditService } from '../../activity-audit';
import { CandidateDirectory } from '../../candidates';
import { FileStore, type IncomingFile, isDownloadable } from '../../files';
import { JobGate } from '../../jobs';
import { ApplicationErrors } from '../domain/application-errors';
import { ApplicationsRepository } from '../infra/applications.repository';
import { type OfferContextRow, OffersRepository } from '../infra/offers.repository';
import { ApplicationAccess } from './application-access.service';
import { ApplicationViews } from './application-views.service';
import { OfferWorkflow } from './offer-workflow.service';

const notNow = (message: string) =>
  new AppError('OFFER_INVALID_CHANGE', message, { status: HttpStatus.CONFLICT });

/**
 * FR-CAN-15: the candidate answers their offer and uploads joining documents; our team reads
 * those documents. Documents are personal data: every download by our team is audited, and
 * the client does not see them here.
 */
@Injectable()
export class JoiningDocumentsUseCase {
  constructor(
    private readonly applications: ApplicationsRepository,
    private readonly offers: OffersRepository,
    private readonly access: ApplicationAccess,
    private readonly candidates: CandidateDirectory,
    private readonly jobs: JobGate,
    private readonly workflow: OfferWorkflow,
    private readonly views: ApplicationViews,
    private readonly files: FileStore,
    private readonly audit: AuditService,
    private readonly outbox: OutboxService,
  ) {}

  // ── The candidate ──

  async respond(offerId: string, input: CandidateOfferResponse): Promise<MyApplication> {
    const actor = this.access.actor('candidate');
    const offer = await this.ownOffer(offerId);
    await this.workflow.update(
      offer,
      {
        action: input.decision,
        reasonId: input.reasonId,
        note: input.note,
        version: input.version,
      },
      { userId: actor.userId, type: 'candidate' },
    );
    return this.myApplication(offer.applicationId);
  }

  async listMine(offerId: string): Promise<JoiningDocumentItem[]> {
    this.access.actor('candidate');
    const offer = await this.ownOffer(offerId);
    return this.list(offer.id, offer.orgId);
  }

  async upload(
    offerId: string,
    docType: JoiningDocType,
    file: IncomingFile | undefined,
  ): Promise<JoiningDocumentItem[]> {
    const actor = this.access.actor('candidate');
    const offer = await this.ownOffer(offerId);
    if (!canUploadJoiningDocs(offer.status as OfferStatus, offer.joining?.status ?? null)) {
      throw notNow('Documents can be added once you accept the offer');
    }
    const count = await this.offers.db.joiningDocument.count({
      where: { offerId: offer.id, deletedAt: null },
    });
    if (count >= JOINING_DOC_LIMITS.perOffer) {
      throw notNow(`Up to ${JOINING_DOC_LIMITS.perOffer} documents`);
    }
    const id = newId();
    const uploaded = await this.files.uploadScan(
      file,
      offer.orgId,
      `joining/${offer.candidateId}`,
      JOINING_DOC_LIMITS.bytes,
    );
    await this.applications.transaction(async (tx) => {
      await this.files.record(uploaded, { type: 'joining_document', id }, tx);
      await tx.joiningDocument.create({
        data: {
          id,
          orgId: offer.orgId,
          offerId: offer.id,
          applicationId: offer.applicationId,
          candidateId: offer.candidateId,
          fileId: uploaded.id,
          docType,
          uploadedBy: actor.userId,
        },
      });
      await this.audit.record(
        {
          action: 'offers.joining_document.uploaded',
          entityType: 'offer',
          entityId: offer.id,
          orgId: offer.orgId,
          after: { documentId: id, docType, size: uploaded.size },
        },
        tx,
      );
      await this.outbox.enqueue(tx, {
        type: 'file.uploaded',
        aggregateType: 'file',
        aggregateId: uploaded.id,
        payload: { v: 1, fileId: uploaded.id },
      });
    });
    return this.list(offer.id, offer.orgId);
  }

  async remove(offerId: string, documentId: string): Promise<JoiningDocumentItem[]> {
    this.access.actor('candidate');
    const offer = await this.ownOffer(offerId);
    if (offer.joining) throw notNow('Documents cannot be removed after joining is recorded');
    const { count } = await this.offers.db.joiningDocument.updateMany({
      where: { id: documentId, offerId: offer.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (count !== 1) throw ApplicationErrors.notFound();
    await this.audit.record({
      action: 'offers.joining_document.removed',
      entityType: 'offer',
      entityId: offer.id,
      orgId: offer.orgId,
      before: { documentId },
    });
    return this.list(offer.id, offer.orgId);
  }

  async downloadMine(offerId: string, documentId: string): Promise<FileDownload> {
    this.access.actor('candidate');
    const offer = await this.ownOffer(offerId);
    return this.link(offer, documentId, false);
  }

  // ── Our team ──

  async listForTeam(offerId: string): Promise<JoiningDocumentItem[]> {
    const offer = await this.teamOffer(offerId);
    return this.list(offer.id, offer.orgId);
  }

  async downloadForTeam(offerId: string, documentId: string): Promise<FileDownload> {
    const offer = await this.teamOffer(offerId);
    return this.link(offer, documentId, true);
  }

  // ── Shared ──

  private async list(offerId: string, orgId: string): Promise<JoiningDocumentItem[]> {
    const rows = await this.offers.db.joiningDocument.findMany({
      where: { offerId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    const refs = await this.files.refs(
      rows.map((r) => r.fileId),
      orgId,
    );
    return rows.flatMap((r) => {
      const file = refs.get(r.fileId);
      if (!file) return [];
      return [
        {
          id: r.id,
          docType: r.docType as JoiningDocType,
          fileName: file.originalName,
          size: file.size,
          uploadedAt: r.createdAt.toISOString(),
          ready: isDownloadable(file.scanStatus),
        },
      ];
    });
  }

  private async link(
    offer: OfferContextRow,
    documentId: string,
    audited: boolean,
  ): Promise<FileDownload> {
    const doc = await this.offers.db.joiningDocument.findFirst({
      where: { id: documentId, offerId: offer.id, deletedAt: null },
    });
    if (!doc) throw ApplicationErrors.notFound();
    const download = await this.files.downloadLink(doc.fileId, offer.orgId);
    if (audited) {
      // Identity and bank documents: a sensitive read (NFR Audit).
      await this.audit.record({
        action: 'offers.joining_document.downloaded',
        entityType: 'offer',
        entityId: offer.id,
        orgId: offer.orgId,
        after: { documentId, docType: doc.docType },
      });
    }
    return download;
  }

  private async ownOffer(offerId: string): Promise<OfferContextRow> {
    const me = await this.candidates.self();
    const offer = await this.offers.findOffer(await this.access.tenantId(), offerId);
    if (!offer || offer.candidateId !== me.id || offer.status === 'revoked') {
      throw ApplicationErrors.notFound();
    }
    return offer;
  }

  private async teamOffer(offerId: string): Promise<OfferContextRow> {
    this.access.actor('internal');
    const offer = await this.offers.findOffer(await this.access.tenantId(), offerId);
    if (!offer) throw ApplicationErrors.notFound();
    await this.jobs.forInternal(offer.jobId, 'offers.offer.read').catch(() => {
      throw ApplicationErrors.notFound();
    });
    return offer;
  }

  private async myApplication(applicationId: string): Promise<MyApplication> {
    const me = await this.candidates.self();
    const rows = await this.applications.listForCandidate(await this.access.tenantId(), me.id);
    const row = rows.filter((r) => r.id === applicationId);
    const jobs = await this.jobs.many(row.map((r) => r.jobId));
    const [view] = this.views.mine(row, jobs);
    if (!view) throw ApplicationErrors.notFound();
    return view;
  }
}
