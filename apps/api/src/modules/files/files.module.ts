import { Module } from '@nestjs/common';
import { FileStore } from './application/file-store.service';
import { FilesRepository } from './infra/files.repository';
import { ObjectStorage } from './infra/object-storage';

/** Object storage and file metadata (FR-PLT-03). Other modules use FileStore. */
@Module({
  providers: [ObjectStorage, FilesRepository, FileStore],
  exports: [FileStore],
})
export class FilesModule {}
