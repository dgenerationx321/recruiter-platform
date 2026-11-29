import { Module } from '@nestjs/common';
import { FileScanner } from './application/file-scanner.service';
import { ObjectStore } from './infra/object-store';

/** Reading uploads from object storage and scanning them for viruses. */
@Module({
  providers: [ObjectStore, FileScanner],
  exports: [FileScanner],
})
export class FilesModule {}
