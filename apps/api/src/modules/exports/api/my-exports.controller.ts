import { Controller, Get, Param } from '@nestjs/common';
import { type ExportJobItem, type FileDownload, UlidSchema } from '@recruit/contracts';
import { ZodPipe } from '@recruit/server-core';
import { MyExportsUseCase } from '../application/my-exports.usecase';

const id = new ZodPipe(UlidSchema);

/** The signed-in person's spreadsheet exports (FR-PLT-07). Starting one lives with its data. */
@Controller('me/exports')
export class MyExportsController {
  constructor(private readonly exports: MyExportsUseCase) {}

  @Get()
  async list(): Promise<{ items: ExportJobItem[] }> {
    return { items: await this.exports.list() };
  }

  @Get(':id')
  get(@Param('id', id) exportId: string): Promise<ExportJobItem> {
    return this.exports.get(exportId);
  }

  @Get(':id/download')
  download(@Param('id', id) exportId: string): Promise<FileDownload> {
    return this.exports.download(exportId);
  }
}
