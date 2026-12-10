import { Module } from '@nestjs/common';
import { FilePurger } from './application/file-purger.service';
import { FileScanner } from './application/file-scanner.service';
import { FileWriter } from './application/file-writer.service';
import { ObjectStore } from './infra/object-store';

/** Reading, scanning and writing files in object storage. */
@Module({
  providers: [ObjectStore, FileScanner, FileWriter, FilePurger],
  exports: [FileScanner, FileWriter, FilePurger],
})
export class FilesModule {}
