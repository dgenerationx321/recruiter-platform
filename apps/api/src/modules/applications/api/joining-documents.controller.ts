import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  type CandidateOfferResponse,
  CandidateOfferResponseSchema,
  type FileDownload,
  JOINING_DOC_LIMITS,
  JoiningDocTypeSchema,
  type JoiningDocumentItem,
  type MyApplication,
  UlidSchema,
} from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import type { z } from 'zod';
import type { IncomingFile } from '../../files';
import { RequirePermission } from '../../iam';
import { JoiningDocumentsUseCase } from '../application/joining-documents.usecase';

const id = new ZodPipe(UlidSchema);

/** One scanned document in `file`, its type in `docType`; FileStore checks the real type. */
const DocumentUpload = FileInterceptor('file', {
  limits: { fileSize: JOINING_DOC_LIMITS.bytes, files: 1, fields: 5 },
});

/** FR-CAN-15: the candidate answers the offer and uploads joining documents. */
@Controller('candidate/offers')
export class CandidateOffersController {
  constructor(private readonly docs: JoiningDocumentsUseCase) {}

  @Post(':id/respond')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('candidates.self.manage')
  respond(
    @Param('id', id) offerId: string,
    @Body(new ZodPipe(CandidateOfferResponseSchema)) body: CandidateOfferResponse,
  ): Promise<MyApplication> {
    return this.docs.respond(offerId, body);
  }

  @Get(':id/documents')
  @RequirePermission('candidates.self.manage')
  list(@Param('id', id) offerId: string): Promise<JoiningDocumentItem[]> {
    return this.docs.listMine(offerId);
  }

  @Post(':id/documents')
  @RequirePermission('candidates.self.manage')
  @UseInterceptors(DocumentUpload)
  upload(
    @Param('id', id) offerId: string,
    @Body(new ZodPipe(JoiningDocTypeSchema)) body: z.output<typeof JoiningDocTypeSchema>,
    @UploadedFile() file: IncomingFile | undefined,
  ): Promise<JoiningDocumentItem[]> {
    return this.docs.upload(offerId, body.docType, file);
  }

  @Delete(':id/documents/:documentId')
  @RequirePermission('candidates.self.manage')
  remove(
    @Param('id', id) offerId: string,
    @Param('documentId', id) documentId: string,
  ): Promise<JoiningDocumentItem[]> {
    return this.docs.remove(offerId, documentId);
  }

  @Get(':id/documents/:documentId/download')
  @RequirePermission('candidates.self.manage')
  download(
    @Param('id', id) offerId: string,
    @Param('documentId', id) documentId: string,
  ): Promise<FileDownload> {
    return this.docs.downloadMine(offerId, documentId);
  }
}

/** FR-CAN-15: our team reads a hire's joining documents; downloads are audited. */
@Controller('internal/offers')
export class InternalJoiningDocumentsController {
  constructor(private readonly docs: JoiningDocumentsUseCase) {}

  @Get(':id/documents')
  @RequirePermission('offers.offer.read')
  list(@Param('id', id) offerId: string): Promise<JoiningDocumentItem[]> {
    return this.docs.listForTeam(offerId);
  }

  @Get(':id/documents/:documentId/download')
  @RequirePermission('offers.offer.read')
  download(
    @Param('id', id) offerId: string,
    @Param('documentId', id) documentId: string,
  ): Promise<FileDownload> {
    return this.docs.downloadForTeam(offerId, documentId);
  }
}
